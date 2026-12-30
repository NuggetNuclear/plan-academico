// Cifrado de la copia en la nube.
// v3 (actual): clave derivada automáticamente desde la cuenta de Google @mail.udp.cl
// (uid + correo normalizado + sal por documento con PBKDF2-SHA-256 → AES-256-GCM).
// v2 (legado): clave derivada de una contraseña manual, soportada solo para migración única.
// Cada escritura usa un IV aleatorio, el uid y la versión van como dato autenticado
// y el texto se rellena a bloques de 4 KB para que el tamaño no delate cuánto progreso hay.

export const ITERACIONES = 600_000;
const BLOQUE = 4096;

/** Lo único que se guarda en Firestore. */
export interface Sobre {
  v: 2 | 3;
  iter: number;
  sal: string;
  iv: string;
  datos: string;
}

const texto = new TextEncoder();

function aBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

const deBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const asociado = (uid: string, version: 2 | 3) => texto.encode(`notas-planner:v${version}:${uid}`);

export const nuevaSal = () => aBase64(crypto.getRandomValues(new Uint8Array(16)));

/** Material determinístico derivado de la cuenta de Google autenticada. */
export function secretoCuenta(uid: string, correo: string): string {
  return `notas-planner:v3:${uid}:${correo.trim().toLowerCase()}`;
}

/** Clave no extraíble: ni este código puede leer sus bytes. */
export async function derivarClave(secreto: string, sal: string, iter = ITERACIONES): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", texto.encode(secreto.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: deBase64(sal), iterations: iter },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Deriva la clave de cifrado automática a partir del uid y correo institucional normalizado. */
export function derivarClaveCuenta(uid: string, correo: string, sal: string, iter = ITERACIONES): Promise<CryptoKey> {
  return derivarClave(secretoCuenta(uid, correo), sal, iter);
}

export async function cifrar(
  clave: CryptoKey,
  sal: string,
  iter: number,
  uid: string,
  datos: unknown,
  version: 2 | 3 = 3,
): Promise<Sobre> {
  const json = texto.encode(JSON.stringify(datos));
  // Relleno con espacios: JSON.parse los ignora al final.
  const relleno = new Uint8Array(Math.ceil((json.length + 1) / BLOQUE) * BLOQUE).fill(0x20);
  relleno.set(json);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: asociado(uid, version) }, clave, relleno);
  return { v: version, iter, sal, iv: aBase64(iv), datos: aBase64(new Uint8Array(cifrado)) };
}

/** Falla si la clave no corresponde, si el documento es de otra cuenta o si fue alterado. */
export async function descifrar(clave: CryptoKey, uid: string, sobre: Sobre): Promise<unknown> {
  const plano = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: deBase64(sobre.iv), additionalData: asociado(uid, sobre.v) },
    clave,
    deBase64(sobre.datos),
  );
  return JSON.parse(new TextDecoder().decode(plano));
}

export const esSobre = (d: unknown): d is Sobre => {
  const s = d as Sobre | null;
  return (s?.v === 2 || s?.v === 3) && [s.sal, s.iv, s.datos].every((x) => typeof x === "string") && Number.isInteger(s.iter) && s.iter > 0;
};
