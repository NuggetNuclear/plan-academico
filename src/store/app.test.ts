// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import malla from "../../public/carreras/inf.json";
import mallaNuevaJson from "../../public/carreras/inf-nueva.json";
import { estadoInicial } from "../core/state";
import { accionDeshacer, borrarEstadosLocales, CLAVE_MALLA, firmaPlanificacion, leerTodosLosEstados, MALLAS_DISPONIBLES, useApp } from "./app";
import { useUI } from "./ui";

beforeEach(() => {
  localStorage.clear();
  useApp.setState({ carga: "cargando", error: null, mallaId: "inf", cambiandoMalla: false, cur: null, malla: null, st: estadoInicial(), pilaDeshacer: [], planesEditados: null });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("inicio y persistencia", () => {
  it("comparte la carga en curso y no reemplaza las ediciones al reiniciar", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => malla }));
    vi.stubGlobal("fetch", fetchMock);
    await Promise.all([useApp.getState().iniciar(), useApp.getState().iniciar()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    useApp.getState().mutar("Cambiar semestre", ({ st }) => { st.semestreActual = 3; });
    await useApp.getState().iniciar();
    expect(useApp.getState().st.semestreActual).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("permite reintentar cuando falla la carga de la malla", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("Sin red")).mockResolvedValue({ ok: true, json: async () => malla }));
    await useApp.getState().iniciar();
    expect(useApp.getState().carga).toBe("error");
    await useApp.getState().iniciar();
    expect(useApp.getState().carga).toBe("listo");
  });

  it("exporta y sincroniza el progreso actual aunque falle localStorage", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => malla })));
    await useApp.getState().iniciar();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Cuota llena"); });
    useApp.getState().mutar("Meta", ({ st }) => { st.prefs.metaPPA = 6; });
    expect(leerTodosLosEstados().inf.prefs.metaPPA).toBe(6);
    expect(useApp.getState().deshacer()).toBe("Meta");
    expect(leerTodosLosEstados().inf.prefs.metaPPA).toBeNull();
  });

  it("las congelaciones cambian las fechas sin descartar los ajustes del plan", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => malla })));
    await useApp.getState().iniciar();
    const { cur, st } = useApp.getState();
    const firma = firmaPlanificacion({ cur: cur!, st });
    const cambiado = structuredClone(st);
    cambiado.congelaciones = [{ desde: 1, duracion: 2 }];
    expect(firmaPlanificacion({ cur: cur!, st: cambiado })).toBe(firma);
    cambiado.maxCreditos = 20;
    expect(firmaPlanificacion({ cur: cur!, st: cambiado })).not.toBe(firma);
  });

  it("el Deshacer de un aviso solo revierte el cambio que anunció", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => malla })));
    await useApp.getState().iniciar();
    useApp.getState().mutar("Nota A", ({ st }) => { st.prefs.metaPPA = 5; });
    const avisoA = accionDeshacer();
    useApp.getState().mutar("Nota B", ({ st }) => { st.maxCreditos = 20; });
    avisoA.fn();
    // B no se revierte por error y A sigue en la pila para el Deshacer general.
    expect(useApp.getState().st.maxCreditos).toBe(20);
    expect(useApp.getState().st.prefs.metaPPA).toBe(5);
    expect(useUI.getState().toasts.at(-1)?.mensaje).toContain("ya no es el último");
    const avisoB = accionDeshacer();
    avisoB.fn();
    expect(useApp.getState().st.maxCreditos).not.toBe(20);
    expect(useApp.getState().st.prefs.metaPPA).toBe(5);
  });

  it("una acción que no cambia nada no deja un paso vacío en Deshacer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => malla })));
    await useApp.getState().iniciar();
    const antes = useApp.getState().pilaDeshacer.length;
    useApp.getState().mutar("Nada", () => {});
    expect(useApp.getState().pilaDeshacer).toHaveLength(antes);
  });

  it("los avisos fijos no se pierden con avisos nuevos", () => {
    useUI.setState({ toasts: [] });
    useUI.getState().toast("Hay una versión nueva", "info", undefined, true);
    for (let i = 0; i < 6; i++) useUI.getState().toast(`Aviso ${i}`);
    const toasts = useUI.getState().toasts;
    expect(toasts.some((t) => t.mensaje === "Hay una versión nueva")).toBe(true);
    expect(toasts.filter((t) => !t.fijo)).toHaveLength(4);
  });
});

describe("multi-malla", () => {
  const mockFetchMallas = () =>
    vi.fn(async (url: string) => {
      if (url === "carreras/inf-nueva.json") return { ok: true, json: async () => mallaNuevaJson };
      if (url === "carreras/inf.json") return { ok: true, json: async () => malla };
      return { ok: false, json: async () => ({}) };
    });

  it("usa inf (Malla 2020) por defecto y expone ambas mallas disponibles", async () => {
    const fetchMock = mockFetchMallas();
    vi.stubGlobal("fetch", fetchMock);
    expect(MALLAS_DISPONIBLES.map((m) => [m.id, m.nombre])).toEqual([
      ["inf", "Malla 2020"],
      ["inf-nueva", "Malla 2026"],
    ]);
    await useApp.getState().iniciar();
    expect(useApp.getState().mallaId).toBe("inf");
    expect(fetchMock).toHaveBeenCalledWith("carreras/inf.json");
  });

  it("cambia entre mallas manteniendo progreso independiente en localStorage", async () => {
    const fetchMock = mockFetchMallas();
    vi.stubGlobal("fetch", fetchMock);
    await useApp.getState().iniciar();

    // Modificar estado en Malla 2020 (inf)
    useApp.getState().mutar("Semestre en inf", ({ st }) => { st.semestreActual = 4; });
    expect(useApp.getState().st.semestreActual).toBe(4);

    // Cambiar a inf-nueva
    const okNueva = await useApp.getState().cambiarMalla("inf-nueva");
    expect(okNueva).toBe(true);
    expect(useApp.getState().mallaId).toBe("inf-nueva");
    expect(useApp.getState().malla?.id).toBe("inf-nueva");
    expect(localStorage.getItem(CLAVE_MALLA)).toBe("inf-nueva");
    // inf-nueva parte con estado inicial (semestre 1), sin contaminar inf
    expect(useApp.getState().st.semestreActual).toBe(1);

    // Modificar estado en inf-nueva
    useApp.getState().mutar("Semestre en nueva", ({ st }) => { st.semestreActual = 2; });
    expect(localStorage.getItem("notas.v1.estado.inf")).toContain('"semestreActual":4');
    expect(localStorage.getItem("notas.v1.estado.inf-nueva")).toContain('"semestreActual":2');

    // leerTodosLosEstados incluye ambas mallas
    const todos = leerTodosLosEstados();
    expect(todos.inf.semestreActual).toBe(4);
    expect(todos["inf-nueva"].semestreActual).toBe(2);

    // Volver a inf restaura su progreso intacto
    const okInf = await useApp.getState().cambiarMalla("inf");
    expect(okInf).toBe(true);
    expect(useApp.getState().mallaId).toBe("inf");
    expect(useApp.getState().st.semestreActual).toBe(4);
  });

  it("recuerda la malla elegida al reiniciar la app", async () => {
    const fetchMock = mockFetchMallas();
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem(CLAVE_MALLA, "inf-nueva");
    localStorage.setItem("notas.v1.estado.inf-nueva", JSON.stringify({ ...estadoInicial(), semestreActual: 5 }));

    await useApp.getState().iniciar();
    expect(useApp.getState().mallaId).toBe("inf-nueva");
    expect(useApp.getState().st.semestreActual).toBe(5);
    expect(fetchMock).toHaveBeenCalledWith("carreras/inf-nueva.json");
  });

  it("no corrompe la malla activa si falla la carga de la otra malla", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "carreras/inf.json") return { ok: true, json: async () => malla };
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);
    await useApp.getState().iniciar();
    useApp.getState().mutar("Semestre", ({ st }) => { st.semestreActual = 6; });

    const ok = await useApp.getState().cambiarMalla("inf-nueva");
    expect(ok).toBe(false);
    expect(useApp.getState().mallaId).toBe("inf");
    expect(useApp.getState().st.semestreActual).toBe(6);
    expect(useApp.getState().cambiandoMalla).toBe(false);
    expect(localStorage.getItem(CLAVE_MALLA)).toBeNull();
  });

  it("borrarEstadosLocales limpia ambas mallas y la preferencia de malla", async () => {
    const fetchMock = mockFetchMallas();
    vi.stubGlobal("fetch", fetchMock);
    await useApp.getState().iniciar();
    useApp.getState().mutar("Inf", ({ st }) => { st.semestreActual = 3; });
    await useApp.getState().cambiarMalla("inf-nueva");
    useApp.getState().mutar("Nueva", ({ st }) => { st.semestreActual = 2; });

    borrarEstadosLocales();
    expect(localStorage.getItem(CLAVE_MALLA)).toBeNull();
    expect(localStorage.getItem("notas.v1.estado.inf")).toBeNull();
    expect(localStorage.getItem("notas.v1.estado.inf-nueva")).toBeNull();
  });
});
