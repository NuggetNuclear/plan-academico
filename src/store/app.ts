import { useMemo } from "react";
import { create } from "zustand";
import { aprobadosSet, idsReprobandoCurso, ramosSemestreActual, reprobacionesPorRamo, type Ctx } from "../core/academic";
import { construirCurriculum, type Curriculum } from "../core/curriculum";
import type { Plan } from "../core/planner";
import { estadoInicial, normalizarEstado, type PlannerState } from "../core/state";
import type { MallaDef, MallaId, MallaOpcion } from "../core/types";
import { sincronizar } from "./mutaciones";
import { escribirLocal, leerLocal, useUI } from "./ui";

/** Malla por defecto (Malla 2020 de Ingeniería Civil en Informática y Telecomunicaciones UDP). */
export const CARRERA_ID: MallaId = "inf";
export const CLAVE_MALLA = "notas.v1.malla";

export const MALLAS_DISPONIBLES: readonly MallaOpcion[] = [
  {
    id: "inf",
    archivo: "carreras/inf.json",
    nombre: "Malla 2020",
    nombreCorto: "Malla 2020",
    descripcion: "Plan antiguo · Ingeniería Civil en Informática y Telecomunicaciones UDP",
  },
  {
    id: "inf-nueva",
    archivo: "carreras/inf-nueva.json",
    nombre: "Malla 2026",
    nombreCorto: "Malla 2026",
    descripcion: "Plan actualizado (Admisión 2026) · Ingeniería Civil en Informática y Telecomunicaciones UDP",
  },
];

export function esMallaIdValida(id: string | null | undefined): id is MallaId {
  return MALLAS_DISPONIBLES.some((m) => m.id === id);
}

export function opcionMalla(id: MallaId): MallaOpcion {
  return MALLAS_DISPONIBLES.find((m) => m.id === id) ?? MALLAS_DISPONIBLES[0];
}

const claveEstado = (carrera: string) => `notas.v1.estado.${carrera}`;
/** Claves de versiones con varias carreras: se limpian al borrar los datos. */
const CLAVES_ANTIGUAS = ["notas.v1.carrera", claveEstado("ds")];
const MAX_DESHACER = 40;
let idCambio = 0;
let inicioEnCurso: Promise<void> | null = null;

function leerMallaGuardada(): MallaId {
  const raw = leerLocal(CLAVE_MALLA);
  return esMallaIdValida(raw) ? raw : CARRERA_ID;
}

function leerEstadoGuardado(id: MallaId): PlannerState | null {
  const raw = leerLocal(claveEstado(id));
  if (!raw) return null;
  try {
    return normalizarEstado(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Progreso guardado en este navegador, con el formato de respaldos y sincronización ({ inf: estado, ... }). */
export function leerTodosLosEstados(): Record<string, PlannerState> {
  const actual = useApp.getState();
  const res: Record<string, PlannerState> = {};
  for (const op of MALLAS_DISPONIBLES) {
    if (actual.carga === "listo" && actual.mallaId === op.id) {
      // La memoria puede estar más al día que localStorage (cuota llena o modo privado).
      res[op.id] = actual.st;
    } else {
      const st = leerEstadoGuardado(op.id);
      if (st) res[op.id] = st;
    }
  }
  return res;
}

function guardarEstadoLocal(id: MallaId, st: PlannerState) {
  escribirLocal(claveEstado(id), JSON.stringify(st));
  window.dispatchEvent(new CustomEvent("notas:guardado"));
}

export function borrarEstadosLocales() {
  [...MALLAS_DISPONIBLES.map((m) => claveEstado(m.id)), CLAVE_MALLA, ...CLAVES_ANTIGUAS].forEach((k) => escribirLocal(k, null));
}

async function cargarMalla(id: MallaId): Promise<MallaDef> {
  const archivo = opcionMalla(id).archivo;
  const res = await fetch(archivo);
  if (!res.ok) throw new Error(`No se pudo cargar la malla (${archivo}).`);
  return (await res.json()) as MallaDef;
}

interface PlanesEditados {
  firma: string;
  planes: Plan[];
}

interface AppStore {
  carga: "cargando" | "listo" | "error";
  error: string | null;
  mallaId: MallaId;
  cambiandoMalla: boolean;
  malla: MallaDef | null;
  cur: Curriculum | null;
  st: PlannerState;
  pilaDeshacer: { st: PlannerState; etiqueta: string; id: number }[];
  planesEditados: PlanesEditados | null;

  iniciar: () => Promise<void>;
  /** Cambia la malla activa (conservando el progreso independiente de cada malla). */
  cambiarMalla: (id: MallaId) => Promise<boolean>;
  /** Aplica un cambio sobre una copia del estado, lo sincroniza y lo guarda. */
  mutar: (etiqueta: string | null, fn: (ctx: Ctx) => void) => void;
  /** Con `id`, solo deshace si ese cambio sigue siendo el último. */
  deshacer: (id?: number) => string | null;
  /** Reemplaza el progreso por el de un respaldo o de la nube ({ inf: estado, ... }). */
  reemplazarTodo: (estados: Record<string, PlannerState>) => void;
  setPlanesEditados: (p: PlanesEditados | null) => void;
}

export const useApp = create<AppStore>((set, get) => ({
  carga: "cargando",
  error: null,
  mallaId: leerMallaGuardada(),
  cambiandoMalla: false,
  malla: null,
  cur: null,
  st: estadoInicial(),
  pilaDeshacer: [],
  planesEditados: null,

  iniciar() {
    if (get().carga === "listo") return Promise.resolve();
    return inicioEnCurso ??= (async () => {
      try {
        const id = leerMallaGuardada();
        const malla = await cargarMalla(id);
        const st = leerEstadoGuardado(id) ?? estadoInicial();
        const cur = construirCurriculum(malla);
        sincronizar({ cur, st });
        set({ mallaId: id, malla, cur, st, carga: "listo", error: null, cambiandoMalla: false, pilaDeshacer: [], planesEditados: null });
      } catch (e) {
        set({ carga: "error", error: e instanceof Error ? e.message : String(e), cambiandoMalla: false });
      }
    })().finally(() => { inicioEnCurso = null; });
  },

  async cambiarMalla(id) {
    if (!esMallaIdValida(id)) return false;
    const s = get();
    if (s.mallaId === id && s.carga === "listo") return true;
    set({ cambiandoMalla: true });
    try {
      const malla = await cargarMalla(id);
      const st = leerEstadoGuardado(id) ?? estadoInicial();
      const cur = construirCurriculum(malla);
      sincronizar({ cur, st });
      escribirLocal(CLAVE_MALLA, id);
      set({ mallaId: id, malla, cur, st, carga: "listo", error: null, cambiandoMalla: false, pilaDeshacer: [], planesEditados: null });
      return true;
    } catch {
      set({ cambiandoMalla: false });
      return false;
    }
  },

  mutar(etiqueta, fn) {
    const s = get();
    if (!s.cur) return;
    const borrador = structuredClone(s.st);
    const ctx: Ctx = { cur: s.cur, st: borrador };
    fn(ctx);
    // Al cambiar de semestre, la carpeta vacía del semestre anterior ya no sirve.
    if (borrador.semestreActual !== s.st.semestreActual) {
      borrador.periodos = borrador.periodos.filter(
        (p) => !(p.tipo === "regular" && p.numero === s.st.semestreActual && p.ramos.length === 0 && !p.ventana),
      );
    }
    sincronizar(ctx);
    // Una acción que no cambió nada no deja un paso vacío en Deshacer.
    if (JSON.stringify(borrador) === JSON.stringify(s.st)) return;
    set({
      st: borrador,
      pilaDeshacer: etiqueta ? [...s.pilaDeshacer.slice(-(MAX_DESHACER - 1)), { st: s.st, etiqueta, id: ++idCambio }] : s.pilaDeshacer,
    });
    guardarEstadoLocal(s.mallaId, borrador);
  },

  deshacer(id) {
    const s = get();
    const ultimo = s.pilaDeshacer.at(-1);
    if (!ultimo || (id !== undefined && ultimo.id !== id)) return null;
    set({ st: ultimo.st, pilaDeshacer: s.pilaDeshacer.slice(0, -1) });
    guardarEstadoLocal(s.mallaId, ultimo.st);
    return ultimo.etiqueta;
  },

  reemplazarTodo(estados) {
    const { cur, mallaId } = get();
    for (const op of MALLAS_DISPONIBLES) {
      if (op.id !== mallaId && estados[op.id]) {
        escribirLocal(claveEstado(op.id), JSON.stringify(normalizarEstado(estados[op.id])));
      }
    }
    const st = structuredClone(estados[mallaId] ?? estadoInicial());
    if (cur) sincronizar({ cur, st });
    CLAVES_ANTIGUAS.forEach((k) => escribirLocal(k, null));
    set({ st, pilaDeshacer: [], planesEditados: null });
    guardarEstadoLocal(mallaId, st);
  },

  setPlanesEditados(p) {
    set({ planesEditados: p });
  },
}));

/** Malla y progreso actuales, listos para las funciones de core/. */
export function useCtx(): Ctx {
  const cur = useApp((s) => s.cur);
  const st = useApp((s) => s.st);
  return useMemo(() => ({ cur: cur!, st }), [cur, st]);
}

/** Lo que afecta a la planificación: si cambia, los planes se recalculan. */
export function firmaPlanificacion(ctx: Ctx): string {
  const { st } = ctx;
  return JSON.stringify([
    ctx.cur.malla.id,
    [...aprobadosSet(ctx)].sort(),
    [...st.cursando].sort(),
    [...idsReprobandoCurso(ctx)].sort(),
    Object.entries(reprobacionesPorRamo(ctx)).sort(([a], [b]) => a.localeCompare(b)),
    ramosSemestreActual(ctx).map((r) => r.id).sort(),
    st.semestreActual,
    st.maxCreditos,
    st.modoPractica,
    Object.entries(st.modoPracticas ?? {}).sort(([a], [b]) => a.localeCompare(b)),
    st.cierrePracticaVerano ?? "antes_febrero",
    Object.entries(st.cierrePracticasVerano ?? {}).sort(([a], [b]) => a.localeCompare(b)),
    Boolean(st.electivosAlFinal),
    st.inglesEximido,
  ]);
}

/**
 * Acción «Deshacer» para el aviso de un cambio recién hecho. Se fija en ese cambio:
 * si después hubo otro, no revierte el equivocado.
 */
export function accionDeshacer(): { etiqueta: string; fn: () => void } {
  const id = useApp.getState().pilaDeshacer.at(-1)?.id;
  return {
    etiqueta: "Deshacer",
    fn: () => {
      if (id === undefined || useApp.getState().deshacer(id) === null)
        useUI.getState().toast("Ese cambio ya no es el último. Usa Deshacer del encabezado.", "info");
    },
  };
}
