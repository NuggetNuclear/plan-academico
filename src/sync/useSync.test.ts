// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  initializeApp: vi.fn(() => ({})),
  onAuth: vi.fn(),
  signInWithPopup: vi.fn(),
  reauthenticateWithPopup: vi.fn(),
  signOut: vi.fn(),
  setCustomParameters: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  confirmar: vi.fn(),
  pedirTexto: vi.fn(),
  toast: vi.fn(),
  leerEstados: vi.fn(),
  derivarClave: vi.fn(),
  derivarClaveCuenta: vi.fn(),
  cifrar: vi.fn(),
  descifrar: vi.fn(),
  esSobre: vi.fn(),
  reemplazarTodo: vi.fn(),
  deleteUser: vi.fn(),
}));

class MockGoogleAuthProvider {
  setCustomParameters = mocks.setCustomParameters;
}

const authInstance = {
  currentUser: { delete: mocks.deleteUser },
};

vi.mock("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js", () => ({ initializeApp: mocks.initializeApp }));
vi.mock("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js", () => ({
  getAuth: () => authInstance,
  onAuthStateChanged: mocks.onAuth,
  signInWithPopup: mocks.signInWithPopup,
  reauthenticateWithPopup: mocks.reauthenticateWithPopup,
  signOut: mocks.signOut,
  GoogleAuthProvider: MockGoogleAuthProvider,
}));
vi.mock("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js", () => ({
  getFirestore: () => ({}),
  getDoc: mocks.getDoc,
  setDoc: mocks.setDoc,
  deleteDoc: mocks.deleteDoc,
  doc: (_db: unknown, _col: string, uid: string) => uid,
}));
vi.mock("../store/app", () => ({
  CARRERA_ID: "inf",
  leerTodosLosEstados: mocks.leerEstados,
  useApp: { getState: () => ({ reemplazarTodo: mocks.reemplazarTodo }) },
}));
vi.mock("../store/ui", () => ({ confirmar: mocks.confirmar, pedirTexto: mocks.pedirTexto, toast: mocks.toast }));
vi.mock("./cifrado", () => ({
  ITERACIONES: 1,
  nuevaSal: () => "sal-nueva",
  derivarClave: mocks.derivarClave,
  derivarClaveCuenta: mocks.derivarClaveCuenta,
  cifrar: mocks.cifrar,
  descifrar: mocks.descifrar,
  esSobre: mocks.esSobre,
}));

const ESTADO_VACIO = { marcas: {}, cursando: [], periodos: [] };
const ESTADO_CON_PROGRESO = { marcas: { CIT1000: 1 }, cursando: [], periodos: [] };

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv("VITE_FIREBASE_API_KEY", "prueba");
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "prueba");
  mocks.getDoc.mockResolvedValue({ exists: () => false });
  mocks.setDoc.mockResolvedValue(undefined);
  mocks.deleteDoc.mockResolvedValue(undefined);
  mocks.signOut.mockResolvedValue(undefined);
  mocks.signInWithPopup.mockResolvedValue({ user: { uid: "persona", email: "persona@mail.udp.cl" } });
  mocks.reauthenticateWithPopup.mockResolvedValue(undefined);
  mocks.deleteUser.mockResolvedValue(undefined);
  mocks.confirmar.mockResolvedValue(true);
  mocks.pedirTexto.mockResolvedValue("clave-anterior");
  mocks.leerEstados.mockReturnValue({ inf: ESTADO_CON_PROGRESO });
  mocks.derivarClave.mockResolvedValue({ tipo: "v2" });
  mocks.derivarClaveCuenta.mockResolvedValue({ tipo: "v3" });
  mocks.cifrar.mockImplementation(async (_clave, sal, iter, _uid, datos, version = 3) => ({
    v: version,
    sal,
    iter,
    iv: "iv",
    datos,
  }));
  mocks.descifrar.mockResolvedValue({ estados: {}, carreraActual: "inf", actualizado: 100 });
  mocks.esSobre.mockImplementation((d: unknown) => {
    const s = d as { v?: number } | null;
    return s?.v === 2 || s?.v === 3;
  });
  // Simula un error dentro de onsuccess, no al abrir la base: tampoco debe bloquear la sincronización.
  vi.stubGlobal("indexedDB", {
    open: () => {
      const request = {
        result: { transaction: () => { throw new Error("Base no disponible"); }, close: vi.fn() },
        onsuccess: () => {},
      };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function conectar(correo = "Estudiante@MAIL.UDP.CL") {
  const sync = await import("./useSync");
  await sync.iniciarSync();
  mocks.onAuth.mock.calls[0][1]({ uid: "persona", displayName: "Prueba", email: correo });
  await vi.waitFor(() => expect(sync.useSync.getState().estado).toBe("sincronizado"));
  return sync;
}

describe("sincronización y autenticación @mail.udp.cl", () => {
  it("comparte la inicialización del SDK entre llamadas concurrentes", async () => {
    const { cargarFirebase } = await import("./useSync");
    const instancias = await Promise.all([cargarFirebase(), cargarFirebase()]);
    expect(instancias[0]).toBe(instancias[1]);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
  });

  it("configura hd=mail.udp.cl y prompt=select_account al iniciar sesión y al eliminar cuenta", async () => {
    const { entrarConGoogle, eliminarCuenta } = await conectar();
    await entrarConGoogle();
    expect(mocks.setCustomParameters).toHaveBeenCalledWith({ hd: "mail.udp.cl", prompt: "select_account" });

    mocks.setCustomParameters.mockClear();
    await eliminarCuenta();
    expect(mocks.setCustomParameters).toHaveBeenCalledWith({ hd: "mail.udp.cl", prompt: "select_account" });
  });

  it("rechaza cuentas fuera de @mail.udp.cl en onAuthStateChanged sin guardar ni sincronizar", async () => {
    const sync = await import("./useSync");
    await sync.iniciarSync();
    mocks.onAuth.mock.calls[0][1]({ uid: "externo", displayName: "Externo", email: "alguien@gmail.com" });
    await vi.waitFor(() => expect(mocks.signOut).toHaveBeenCalledTimes(1));
    expect(sync.useSync.getState().usuario).toBeNull();
    expect(sync.useSync.getState().estado).toBe("local");
    expect(mocks.getDoc).not.toHaveBeenCalled();
    expect(mocks.setDoc).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith("Solo se permiten cuentas institucionales @mail.udp.cl.", "error");
  });

  it("rechaza cuentas fuera de @mail.udp.cl tras signInWithPopup", async () => {
    mocks.signInWithPopup.mockResolvedValueOnce({ user: { uid: "externo2", email: "usuario@udp.cl" } });
    const { entrarConGoogle, useSync } = await import("./useSync");
    await entrarConGoogle();
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(useSync.getState().usuario).toBeNull();
    expect(mocks.toast).toHaveBeenCalledWith("Solo se permiten cuentas institucionales @mail.udp.cl.", "error");
  });

  it("cifra y sincroniza automáticamente con la cuenta @mail.udp.cl sin pedir contraseña", async () => {
    const sync = await conectar("Estudiante@MAIL.UDP.CL");
    expect(sync.useSync.getState().usuario?.correo).toBe("estudiante@mail.udp.cl");
    expect(mocks.pedirTexto).not.toHaveBeenCalled();
    expect(mocks.derivarClaveCuenta).toHaveBeenCalledWith("persona", "estudiante@mail.udp.cl", "sal-nueva", 1);
    expect(mocks.setDoc).toHaveBeenCalledTimes(1);
    expect(mocks.setDoc.mock.calls[0][1].v).toBe(3);
  });

  it("descifra automáticamente un sobre v3 existente sin pedir contraseña", async () => {
    const sobreV3 = { v: 3, iter: 1, sal: "sal-nube", iv: "iv", datos: "cifrado" };
    mocks.getDoc.mockResolvedValueOnce({ exists: () => true, data: () => sobreV3 });
    mocks.leerEstados.mockReturnValue({ inf: ESTADO_VACIO });
    mocks.descifrar.mockResolvedValueOnce({
      estados: { inf: ESTADO_CON_PROGRESO },
      carreraActual: "inf",
      actualizado: 12345,
    });

    const sync = await conectar("persona@mail.udp.cl");
    expect(mocks.pedirTexto).not.toHaveBeenCalled();
    expect(mocks.derivarClaveCuenta).toHaveBeenCalledWith("persona", "persona@mail.udp.cl", "sal-nube", 1);
    expect(mocks.reemplazarTodo).toHaveBeenCalledTimes(1);
    expect(sync.useSync.getState().ultima).toBe(12345);
  });

  it("migra un sobre legado v2 ingresando la contraseña anterior una sola vez", async () => {
    const sobreV2 = { v: 2, iter: 1, sal: "sal-v2", iv: "iv", datos: "cifrado-v2" };
    mocks.getDoc.mockResolvedValueOnce({ exists: () => true, data: () => sobreV2 });
    mocks.leerEstados.mockReturnValue({ inf: ESTADO_VACIO });
    mocks.confirmar.mockResolvedValueOnce(true); // elige ingresar contraseña anterior
    mocks.pedirTexto.mockResolvedValueOnce("mi-clave-vieja");
    mocks.descifrar.mockResolvedValueOnce({
      estados: { inf: ESTADO_CON_PROGRESO },
      carreraActual: "inf",
      actualizado: 500,
    });

    await conectar("persona@mail.udp.cl");
    expect(mocks.derivarClave).toHaveBeenCalledWith("mi-clave-vieja", "sal-v2", 1);
    expect(mocks.derivarClaveCuenta).toHaveBeenCalledWith("persona", "persona@mail.udp.cl", "sal-nueva", 1);
    expect(mocks.reemplazarTodo).toHaveBeenCalledTimes(1);
    expect(mocks.setDoc).toHaveBeenCalledTimes(1);
    expect(mocks.setDoc.mock.calls[0][1].v).toBe(3);
    expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining("migró"));
  });

  it("permite reemplazar un sobre legado v2 con los datos locales en formato v3", async () => {
    const sobreV2 = { v: 2, iter: 1, sal: "sal-v2", iv: "iv", datos: "cifrado-v2" };
    mocks.getDoc.mockResolvedValueOnce({ exists: () => true, data: () => sobreV2 });
    mocks.confirmar
      .mockResolvedValueOnce(false) // elige reemplazar nube
      .mockResolvedValueOnce(true); // confirma reemplazo destructivo

    await conectar("persona@mail.udp.cl");
    expect(mocks.pedirTexto).not.toHaveBeenCalled();
    expect(mocks.derivarClaveCuenta).toHaveBeenCalledWith("persona", "persona@mail.udp.cl", "sal-nueva", 1);
    expect(mocks.setDoc).toHaveBeenCalledTimes(1);
    expect(mocks.setDoc.mock.calls[0][1].v).toBe(3);
  });

  it("serializa las subidas y termina con el progreso más reciente", async () => {
    const { sincronizarAhora } = await conectar();
    mocks.setDoc.mockClear();
    let terminar!: () => void;
    mocks.setDoc.mockImplementationOnce(() => new Promise<void>((resolve) => { terminar = resolve; }));
    const primera = sincronizarAhora();
    await vi.waitFor(() => expect(mocks.setDoc).toHaveBeenCalledTimes(1));
    mocks.leerEstados.mockReturnValue({ inf: { ...ESTADO_CON_PROGRESO, semestreActual: 2 } });
    const segunda = sincronizarAhora();
    expect(mocks.setDoc).toHaveBeenCalledTimes(1);
    terminar();
    await Promise.all([primera, segunda]);
    expect(mocks.setDoc).toHaveBeenCalledTimes(2);
    expect(mocks.setDoc.mock.calls[1][1].datos.estados.inf.semestreActual).toBe(2);
  });

  it.each([false, true])("ignora una consulta de nube pendiente tras cerrar sesión (error: %s)", async (falla) => {
    const sync = await import("./useSync");
    let terminar!: (valor: unknown) => void;
    mocks.getDoc.mockImplementationOnce(
      () => new Promise((resolve, reject) => { terminar = (valor) => (falla ? reject(new Error("Sin red")) : resolve(valor)); }),
    );
    await sync.iniciarSync();
    const onAuth = mocks.onAuth.mock.calls[0][1];
    onAuth({ uid: "persona", email: "persona@mail.udp.cl" });
    await vi.waitFor(() => expect(mocks.getDoc).toHaveBeenCalledTimes(1));
    onAuth(null);
    terminar({ exists: () => false });
    await vi.waitFor(() => expect(sync.useSync.getState().estado).toBe("local"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sync.useSync.getState().estado).toBe("local");
    expect(mocks.setDoc).not.toHaveBeenCalled();
    expect(mocks.reemplazarTodo).not.toHaveBeenCalled();
  });
});
