import { describe, expect, it } from "vitest";
import { cifrar, derivarClave, derivarClaveCuenta, descifrar, esSobre, nuevaSal } from "./cifrado";

// Pocas iteraciones para que el test sea rápido; la app usa ITERACIONES.
const ITER = 1000;
const datos = { estados: { inf: { semestreActual: 3, notas: "ñandú 7,0" } }, actualizado: 1 };

describe("cifrado de la copia en la nube", () => {
  it("deriva automáticamente desde cuenta @mail.udp.cl normalizada y genera sobre v3", async () => {
    const sal = nuevaSal();
    const clave = await derivarClaveCuenta("uid-1", "Estudiante.UDP@MAIL.UDP.CL ", sal, ITER);
    const sobre = await cifrar(clave, sal, ITER, "uid-1", datos);
    expect(sobre.v).toBe(3);
    expect(esSobre(sobre)).toBe(true);
    expect(JSON.stringify(sobre)).not.toContain("semestreActual");

    const claveMismaCuenta = await derivarClaveCuenta("uid-1", "estudiante.udp@mail.udp.cl", sal, ITER);
    expect(await descifrar(claveMismaCuenta, "uid-1", sobre)).toEqual(datos);
  });

  it("rechaza otro correo, otra cuenta, otra versión o un byte alterado", async () => {
    const sal = nuevaSal();
    const clave = await derivarClaveCuenta("uid-1", "a@mail.udp.cl", sal, ITER);
    const sobre = await cifrar(clave, sal, ITER, "uid-1", datos);

    const claveOtroCorreo = await derivarClaveCuenta("uid-1", "b@mail.udp.cl", sal, ITER);
    await expect(descifrar(claveOtroCorreo, "uid-1", sobre)).rejects.toThrow();
    await expect(descifrar(clave, "uid-2", sobre)).rejects.toThrow();
    await expect(descifrar(clave, "uid-1", { ...sobre, v: 2 })).rejects.toThrow();

    const bytes = Uint8Array.from(atob(sobre.datos), (c) => c.charCodeAt(0));
    bytes[0] ^= 1;
    await expect(descifrar(clave, "uid-1", { ...sobre, datos: btoa(String.fromCharCode(...bytes)) })).rejects.toThrow();
  });

  it("mantiene compatibilidad de descifrado con sobres legados v2", async () => {
    const sal = nuevaSal();
    const claveV2 = await derivarClave("una contraseña larga", sal, ITER);
    const sobreV2 = await cifrar(claveV2, sal, ITER, "uid-1", datos, 2);
    expect(sobreV2.v).toBe(2);
    expect(esSobre(sobreV2)).toBe(true);
    expect(await descifrar(claveV2, "uid-1", sobreV2)).toEqual(datos);
  });

  it("usa un IV nuevo en cada escritura y rellena a bloques de 4 KB", async () => {
    const sal = nuevaSal();
    const clave = await derivarClaveCuenta("u", "estudiante@mail.udp.cl", sal, ITER);
    const [a, b] = [await cifrar(clave, sal, ITER, "u", datos), await cifrar(clave, sal, ITER, "u", { ...datos, extra: "x".repeat(100) })];
    expect(a.iv).not.toBe(b.iv);
    expect(atob(a.datos).length).toBe(atob(b.datos).length); // 4096 + 16 de la etiqueta GCM
    expect(atob(a.datos).length).toBe(4096 + 16);
  });
});
