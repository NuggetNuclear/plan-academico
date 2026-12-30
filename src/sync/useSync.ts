// Sincronización opcional con una cuenta institucional de Google @mail.udp.cl (Firebase Auth + Firestore).
// Solo se activa si defines las variables VITE_FIREBASE_* (ver README). Sin ellas,
// la app funciona igual guardando todo en el navegador.
// La copia en la nube se cifra automáticamente con la cuenta de Google autenticada (ver cifrado.ts).
import { create } from "zustand";
import { normalizarEstado, type PlannerState } from "../core/state";
import { CARRERA_ID, leerTodosLosEstados, useApp } from "../store/app";
import { confirmar, pedirTexto, toast } from "../store/ui";
import { ITERACIONES, cifrar, derivarClave, derivarClaveCuenta, descifrar, esSobre, nuevaSal, type Sobre } from "./cifrado";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2";
const COLECCION = "usuarios";
const ESPERA_SUBIDA_MS = 1500;
export const DOMINIO_INSTITUCIONAL = "@mail.udp.cl";
export const ERROR_DOMINIO = "Solo se permiten cuentas institucionales @mail.udp.cl.";

export function esCorreoInstitucional(correo: string | null | undefined): boolean {
  if (typeof correo !== "string") return false;
  const limpio = correo.trim().toLowerCase();
  return limpio.endsWith(DOMINIO_INSTITUCIONAL) && limpio.length > DOMINIO_INSTITUCIONAL.length;
}

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const syncDisponible = !!(config.apiKey && config.projectId);

type EstadoSync = "local" | "conectando" | "sincronizando" | "sincronizado" | "sin-conexion" | "error" | "bloqueado";

interface Nube {
  estados: Record<string, PlannerState>;
  carreraActual: string | null;
  actualizado: number;
}

export interface Conflicto {
  nube: Nube;
  local: Record<string, PlannerState>;
}

interface Usuario {
  uid: string;
  nombre: string;
  correo: string;
  foto: string | null;
}

interface SyncStore {
  estado: EstadoSync;
  usuario: Usuario | null;
  ultima: number | null;
  conflicto: Conflicto | null;
}

export const useSync = create<SyncStore>(() => ({
  estado: "local",
  usuario: null,
  ultima: null,
  conflicto: null,
}));

export function estadoSync(s: SyncStore): { texto: string; tono: "ok" | "warn" | "neutro" } {
  if (!s.usuario) return { texto: syncDisponible ? "Sin sincronizar" : "Guardado en este equipo", tono: "neutro" };
  switch (s.estado) {
    case "sincronizado":
      return { texto: "Sincronizado", tono: "ok" };
    case "sincronizando":
    case "conectando":
      return { texto: "Sincronizando…", tono: "warn" };
    case "sin-conexion":
      return { texto: "Sin conexión", tono: "warn" };
    case "error":
      return { texto: "Error al sincronizar", tono: "warn" };
    case "bloqueado":
      return { texto: "Migración de respaldo pendiente", tono: "warn" };
    default:
      return { texto: "Conectado", tono: "neutro" };
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Firebase = { auth: any; db: any; m: any };
let fb: Firebase | null = null;
let cargandoFirebase: Promise<Firebase> | null = null;
let temporizador: ReturnType<typeof setTimeout> | null = null;
let aplicandoNube = false;
// Nada se sube hasta comparar con la nube: si no, el progreso de otro equipo se pisa.
let reconciliado = false;
let pendienteMigrar = false;
let enCurso: Promise<void> | null = null;
let subidaEnCurso: Promise<boolean> | null = null;
let repetirSubida = false;
let rechazadoReciente: string | null = null;

interface Llave {
  v?: 2 | 3;
  clave: CryptoKey;
  sal: string;
  iter: number;
}

// Clave de cifrado derivada de la cuenta de Google. Se recuerda en IndexedDB como CryptoKey no extraíble
// para evitar re-derivar PBKDF2 en cada visita.
let llave: Llave | null = null;
const CANCELADO = Symbol("cancelado");

function crearProveedorGoogle(m: any) {
  const provider = new m.GoogleAuthProvider();
  provider.setCustomParameters({ hd: "mail.udp.cl", prompt: "select_account" });
  return provider;
}

function almacen<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  return new Promise((ok) => {
    try {
      const abrir = indexedDB.open("notas-cifrado", 1);
      abrir.onupgradeneeded = () => abrir.result.createObjectStore("claves");
      abrir.onerror = () => ok(undefined);
      abrir.onsuccess = () => {
        const bd = abrir.result;
        try {
          const tx = bd.transaction("claves", modo);
          const r = fn(tx.objectStore("claves"));
          let resultado: T | undefined;
          r.onsuccess = () => { resultado = r.result as T; };
          tx.oncomplete = () => (ok(resultado), bd.close());
          tx.onabort = tx.onerror = () => (ok(undefined), bd.close());
        } catch {
          bd.close();
          ok(undefined);
        }
      };
    } catch {
      ok(undefined);
    }
  });
}

async function recordar(u: Usuario, l: Llave) {
  if (useSync.getState().usuario?.uid !== u.uid) return;
  llave = l;
  await almacen("readwrite", (s) => s.put(l, u.uid));
}

async function olvidarClave() {
  const u = useSync.getState().usuario;
  llave = null;
  if (u) await almacen("readwrite", (s) => s.delete(u.uid));
}

async function crearClaveCuenta(u: Usuario): Promise<boolean> {
  const sal = nuevaSal();
  const clave = await derivarClaveCuenta(u.uid, u.correo, sal, ITERACIONES);
  if (useSync.getState().usuario?.uid !== u.uid) return false;
  await recordar(u, { v: 3, clave, sal, iter: ITERACIONES });
  return useSync.getState().usuario?.uid === u.uid;
}

async function rechazarCuentaNoInstitucional(auth: any, m: any, uid?: string) {
  reconciliado = false;
  pendienteMigrar = false;
  await olvidarClave();
  useSync.setState({ usuario: null, estado: "local", conflicto: null });
  try {
    await m.signOut(auth);
  } catch {
    /* ignorar si ya se cerró */
  }
  const clave = uid ?? "__no_udp__";
  if (rechazadoReciente !== clave) {
    rechazadoReciente = clave;
    toast(ERROR_DOMINIO, "error");
    setTimeout(() => {
      if (rechazadoReciente === clave) rechazadoReciente = null;
    }, 1000);
  }
}

function nubeDesde(d: unknown): Nube {
  const x = (d ?? {}) as { estados?: Record<string, unknown>; carreraActual?: string; actualizado?: number };
  return {
    // Se normaliza igual que lo local: mismos ids migrados, y la nube también es una entrada no confiable.
    estados: Object.fromEntries(Object.entries(x.estados ?? {}).map(([k, v]) => [k, normalizarEstado(v)])),
    carreraActual: x.carreraActual ?? null,
    actualizado: Number(x.actualizado) || 0,
  };
}

type ResultadoSobre = { nube: Nube | null; migrar: boolean } | typeof CANCELADO;

/** Migra una copia antigua v2 (con contraseña manual) al cifrado automático v3 con Google. */
async function migrarSobreV2(u: Usuario, sobre: Sobre): Promise<ResultadoSobre> {
  const usarContrasena = await confirmar({
    titulo: "Actualizar cifrado de tu respaldo",
    mensaje:
      "Tu copia en la nube usa una contraseña anterior. Ahora el respaldo se cifra automáticamente con tu cuenta de Google @mail.udp.cl.\n\nPuedes ingresar tu contraseña anterior una sola vez para migrarla, o reemplazar la copia en la nube con los datos de este dispositivo.",
    aceptar: "Ingresar contraseña",
    cancelar: "Reemplazar nube",
  });
  if (useSync.getState().usuario?.uid !== u.uid) return CANCELADO;

  if (!usarContrasena) {
    const confirmarReemplazo = await confirmar({
      titulo: "Reemplazar copia en la nube",
      mensaje:
        "Se reemplazará la copia anterior en la nube por el progreso de este dispositivo, cifrado automáticamente con tu cuenta @mail.udp.cl. Lo que estaba solo en la nube se perderá.",
      aceptar: "Reemplazar",
      peligro: true,
    });
    if (!confirmarReemplazo || useSync.getState().usuario?.uid !== u.uid) return CANCELADO;
    return (await crearClaveCuenta(u)) ? { nube: null, migrar: false } : CANCELADO;
  }

  let error = "";
  for (;;) {
    const c = await pedirTexto({
      titulo: "Migrar respaldo anterior",
      mensaje: `${error}Ingresa tu contraseña anterior una sola vez. Luego tus datos quedarán cifrados automáticamente con tu cuenta @mail.udp.cl.`,
      aceptar: "Migrar",
      campo: { etiqueta: "Contraseña anterior", tipo: "password", autoComplete: "current-password" },
    });
    if (c === null || useSync.getState().usuario?.uid !== u.uid) return CANCELADO;
    const claveVieja = await derivarClave(c, sobre.sal, sobre.iter);
    try {
      const nube = nubeDesde(await descifrar(claveVieja, u.uid, sobre));
      if (!(await crearClaveCuenta(u))) return CANCELADO;
      return { nube, migrar: true };
    } catch {
      error = "Contraseña incorrecta.\n\n";
    }
  }
}

/** Deriva o recupera la clave de la cuenta de Google y descifra la copia en la nube. */
async function abrirSobre(u: Usuario, sobre: Sobre | null): Promise<ResultadoSobre> {
  const recordada = llave ?? (await almacen<Llave>("readonly", (s) => s.get(u.uid))) ?? null;
  if (useSync.getState().usuario?.uid !== u.uid) return CANCELADO;
  llave = recordada;

  if (!sobre) {
    if (llave?.v === 3) return { nube: null, migrar: false };
    return (await crearClaveCuenta(u)) ? { nube: null, migrar: false } : CANCELADO;
  }

  if (sobre.v === 3) {
    if (llave?.v === 3 && llave.sal === sobre.sal && llave.iter === sobre.iter) {
      try {
        return { nube: nubeDesde(await descifrar(llave.clave, u.uid, sobre)), migrar: false };
      } catch {
        /* se vuelve a derivar desde la cuenta */
      }
    }
    const clave = await derivarClaveCuenta(u.uid, u.correo, sobre.sal, sobre.iter);
    if (useSync.getState().usuario?.uid !== u.uid) return CANCELADO;
    const nube = nubeDesde(await descifrar(clave, u.uid, sobre));
    await recordar(u, { v: 3, clave, sal: sobre.sal, iter: sobre.iter });
    return { nube, migrar: false };
  }

  // Sobre legado v2 (contraseña manual): primero intenta descifrar con clave recordada en este dispositivo.
  if (llave?.sal === sobre.sal) {
    try {
      const nube = nubeDesde(await descifrar(llave.clave, u.uid, sobre));
      if (!(await crearClaveCuenta(u))) return CANCELADO;
      return { nube, migrar: true };
    } catch {
      /* falla automática: ofrece migración única */
    }
  }

  return migrarSobreV2(u, sobre);
}

const importar = (ruta: string) => import(/* @vite-ignore */ `${SDK}/${ruta}`);

export function cargarFirebase(): Promise<Firebase> {
  if (fb) return Promise.resolve(fb);
  return cargandoFirebase ??= (async () => {
    const [app, auth, fs] = await Promise.all([importar("firebase-app.js"), importar("firebase-auth.js"), importar("firebase-firestore.js")]);
    const instancia = app.initializeApp(config);
    fb = { auth: auth.getAuth(instancia), db: fs.getFirestore(instancia), m: { ...auth, ...fs } };
    return fb;
  })().finally(() => { cargandoFirebase = null; });
}

const tieneProgreso = (estados: Record<string, PlannerState>) =>
  Object.values(estados).some((s) => Object.keys(s.marcas).length > 0 || s.cursando.length > 0 || s.periodos.some((p) => p.ramos.length > 0));

const firma = (estados: Record<string, PlannerState>) => JSON.stringify(Object.keys(estados).sort().map((k) => [k, estados[k]]));

async function leerSobre(uid: string): Promise<Sobre | null> {
  const { db, m } = await cargarFirebase();
  const snap = await m.getDoc(m.doc(db, COLECCION, uid));
  const d = snap.exists() ? snap.data() : null;
  // Un documento sin cifrar (anterior al cifrado) cuenta como vacío y se reemplaza al subir.
  return esSobre(d) ? d : null;
}

function subir(): Promise<boolean> {
  if (subidaEnCurso) {
    repetirSubida = true;
    return subidaEnCurso;
  }
  // Se serializan las escrituras: una subida antigua no puede terminar después de la más nueva y pisarla.
  return subidaEnCurso = (async () => {
    try {
      let guardado: boolean;
      do {
        repetirSubida = false;
        guardado = await subirAhora();
      } while (repetirSubida);
      return guardado;
    } finally {
      subidaEnCurso = null;
    }
  })();
}

async function subirAhora(): Promise<boolean> {
  const { usuario: u, conflicto } = useSync.getState();
  const clave = llave;
  if (!u || conflicto || !reconciliado || !clave) return false;
  const estados = leerTodosLosEstados();
  try {
    const { db, m } = await cargarFirebase();
    useSync.setState({ estado: "sincronizando" });
    const ahora = Date.now();
    const sobre = await cifrar(clave.clave, clave.sal, clave.iter, u.uid, { estados, carreraActual: CARRERA_ID, actualizado: ahora }, 3);
    if (useSync.getState().usuario?.uid !== u.uid || llave !== clave || !reconciliado) return false;
    await m.setDoc(m.doc(db, COLECCION, u.uid), sobre);
    if (useSync.getState().usuario?.uid === u.uid) useSync.setState({ estado: "sincronizado", ultima: ahora });
    return true;
  } catch {
    if (useSync.getState().usuario?.uid === u.uid) useSync.setState({ estado: navigator.onLine ? "error" : "sin-conexion" });
    return false;
  }
}

// Una sola a la vez: evita reconciliaciones duplicadas entre inicio de sesión y evento "online".
const reconciliar = (u: Usuario) => (enCurso ??= reconciliarAhora(u).finally(() => (enCurso = null)));

async function reconciliarAhora(u: Usuario) {
  reconciliado = false;
  pendienteMigrar = false;
  useSync.setState({ estado: "conectando" });
  try {
    const resultado = await abrirSobre(u, await leerSobre(u.uid));
    if (useSync.getState().usuario?.uid !== u.uid) return;
    if (resultado === CANCELADO) return void useSync.setState({ estado: "bloqueado" });
    const { nube, migrar } = resultado;
    const local = leerTodosLosEstados();
    if (!nube || !tieneProgreso(nube.estados)) {
      reconciliado = true;
      await subir();
      return;
    }
    if (!tieneProgreso(local) || firma(local) === firma(nube.estados)) {
      reconciliado = true;
      aplicandoNube = true;
      useApp.getState().reemplazarTodo(nube.estados);
      aplicandoNube = false;
      if (migrar) {
        if (await subir()) toast("Tu respaldo se migró al cifrado automático con tu cuenta @mail.udp.cl.");
      } else {
        useSync.setState({ estado: "sincronizado", ultima: nube.actualizado });
      }
      return;
    }
    pendienteMigrar = migrar;
    useSync.setState({ conflicto: { nube, local }, estado: "local" });
  } catch {
    if (useSync.getState().usuario?.uid === u.uid) useSync.setState({ estado: navigator.onLine ? "error" : "sin-conexion" });
  }
}

export async function resolverConflicto(eleccion: "nube" | "local") {
  const c = useSync.getState().conflicto;
  if (!c) return;
  const migrar = pendienteMigrar;
  pendienteMigrar = false;
  useSync.setState({ conflicto: null });
  reconciliado = true;
  if (eleccion === "nube") {
    aplicandoNube = true;
    useApp.getState().reemplazarTodo(c.nube.estados);
    aplicandoNube = false;
    if (migrar) {
      if (await subir()) toast("Se cargó y migró el progreso de tu cuenta.");
      else toast("Se cargó el progreso, pero no se pudo completar la migración. Vuelve a sincronizar.", "error");
    } else {
      useSync.setState({ estado: "sincronizado", ultima: c.nube.actualizado });
      toast("Se cargó el progreso de tu cuenta.");
    }
  } else {
    if (await subir()) toast("Tu cuenta quedó con el progreso de este dispositivo.");
    else toast("No se pudo actualizar tu cuenta. Tu progreso sigue en este dispositivo.", "error");
  }
}

let iniciado = false;
export async function iniciarSync() {
  if (iniciado || !syncDisponible) return;
  iniciado = true;
  try {
    const { auth, m } = await cargarFirebase();
    m.onAuthStateChanged(auth, (user: any) => {
      if (!user) {
        reconciliado = false;
        pendienteMigrar = false;
        // Al cerrar sesión, este dispositivo olvida la clave.
        olvidarClave();
        useSync.setState({ usuario: null, estado: "local", conflicto: null });
        return;
      }
      if (!esCorreoInstitucional(user.email)) {
        reconciliado = false;
        pendienteMigrar = false;
        useSync.setState({ usuario: null, estado: "local", conflicto: null });
        void rechazarCuentaNoInstitucional(auth, m, user.uid);
        return;
      }
      const u: Usuario = {
        uid: user.uid,
        nombre: user.displayName ?? "Tu cuenta",
        correo: user.email.trim().toLowerCase(),
        foto: user.photoURL ?? null,
      };
      useSync.setState({ usuario: u });
      reconciliar(u);
    });
    window.addEventListener("notas:guardado", () => {
      if (aplicandoNube || !useSync.getState().usuario || useSync.getState().conflicto) return;
      if (temporizador) clearTimeout(temporizador);
      temporizador = setTimeout(subir, ESPERA_SUBIDA_MS);
    });
    window.addEventListener("online", sincronizarAhora);
  } catch {
    // Sin conexión al abrir: se reintenta cuando vuelva la red.
    iniciado = false;
    window.addEventListener("online", iniciarSync, { once: true });
    useSync.setState({ estado: "error" });
  }
}

export async function entrarConGoogle() {
  if (!syncDisponible) return;
  try {
    const { auth, m } = await cargarFirebase();
    const cred = await m.signInWithPopup(auth, crearProveedorGoogle(m));
    const user = cred?.user;
    if (user && !esCorreoInstitucional(user.email)) {
      await rechazarCuentaNoInstitucional(auth, m, user.uid);
    }
  } catch (e: any) {
    if (e?.code !== "auth/popup-closed-by-user") toast("No se pudo iniciar sesión con Google.", "error");
  }
}

export async function cerrarSesion() {
  if (!fb) return;
  if (temporizador) clearTimeout(temporizador);
  reconciliado = false;
  pendienteMigrar = false;
  await fb.m.signOut(fb.auth);
  toast("Sesión cerrada. Tu progreso sigue en este dispositivo.", "info");
}

export function sincronizarAhora() {
  const u = useSync.getState().usuario;
  if (u) return reconciliado ? subir() : reconciliar(u);
}

export async function eliminarCuenta() {
  const u = useSync.getState().usuario;
  if (!u || !fb) return;
  const { auth, db, m } = fb;
  try {
    // Firebase exige un inicio de sesión reciente para borrar la cuenta: se pide antes de tocar los datos.
    await m.reauthenticateWithPopup(auth.currentUser, crearProveedorGoogle(m));
    reconciliado = false;
    pendienteMigrar = false;
    await m.deleteDoc(m.doc(db, COLECCION, u.uid));
    await auth.currentUser.delete();
    toast("Se eliminaron tu cuenta y los datos guardados en la nube.");
  } catch (e: any) {
    if (e?.code !== "auth/popup-closed-by-user") toast("No se pudo eliminar la cuenta. Inténtalo de nuevo.", "error");
  }
}
