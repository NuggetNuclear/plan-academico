import type { Congelacion } from "./state";
import type { MallaDef, Ramo, RamoDef } from "./types";

/**
 * Constantes reglamentarias verificadas UDP / EIT:
 * - Tope regular: 36 cr./semestre (Regl. Pregrado UDP, Título VII, Art. 16).
 * - Sobrecarga académica: hasta 42 cr./semestre (+6 cr. = 1 ramo adicional, solicitud a Dirección de Escuela, Art. 16).
 * - Cursos de verano DEGE: máx. 1 curso/temporada (5 cr., CFG o Inglés).
 * - Titulación EIT (vigente desde 1-2023): CIT4011 Examen (2), CIT4012 Memoria (1), CIT4013 Taller Prof. (2), CIT4014 Paper (0).
 * - Levantamiento de prerrequisito / correquisito excepcional: Regl. FIC Art. 30–31 (acotado para MEGA CRAM).
 */
export const REGLAMENTO_UDP = {
  maxCreditosRegular: 36,
  maxCreditosSobrecarga: 42,
  minSemestresParaSobrecarga: 2,
  maxCursosVeranoDEGE: 1,
  maxCondicionalesPorSemestre: 1,
  maxCondicionalesTotal: 3,
  maxPendientesTitulacion: {
    CIT4011: 2,
    CIT4012: 1,
    CIT4013: 2,
    CIT4014: 0,
  },
} as const;

export interface Curriculum {
  malla: MallaDef;
  ramos: Ramo[];
  map: Record<string, Ramo>;
  /** Todos los ramos de la carrera (para el historial). */
  catalogo: Record<string, RamoDef>;
  desbloquea: Record<string, string[]>;
  prereqs: Record<string, string[]>;
  /** Cuántos ramos dependen (directa o indirectamente) de cada ramo. */
  peso: Record<string, number>;
  semestresObjetivo: number;
  maxCreditosSemestre: number;
  tipos: Record<string, string>;
  areas: Record<string, string>;
}

/** Electivos cuyo nombre real lo define la persona. */
export function esPersonalizable(r: RamoDef | undefined): boolean {
  return !!r && /electivo/i.test(r.nombre);
}

export function construirCurriculum(malla: MallaDef): Curriculum {
  const catalogo: Record<string, RamoDef> = {};
  malla.ramos.forEach((r) => (catalogo[r.id] = r));

  const ramos: Ramo[] = malla.ramos.map((r) => ({
    ...r,
    req: [...(r.req ?? [])],
    tipo: r.tipo ?? "ESP",
    reqPractica: [],
  }));

  // Las prácticas con regla exigen todo lo de la malla hasta cierto semestre.
  ramos.forEach((r) => {
    if (!r.reglaPractica) return;
    const hasta = r.reglaPractica.hastaSemestre;
    r.reqPractica = ramos
      .filter((x) => x.id !== r.id && x.semestre >= 1 && x.semestre <= hasta)
      .map((x) => x.id);
  });

  const map: Record<string, Ramo> = {};
  const desbloquea: Record<string, string[]> = {};
  const prereqs: Record<string, string[]> = {};
  ramos.forEach((r) => {
    map[r.id] = r;
    desbloquea[r.id] = [];
  });
  ramos.forEach((r) => {
    prereqs[r.id] = [...r.req, ...r.reqPractica];
    [...r.req, ...r.reqPractica].forEach((id) => desbloquea[id]?.push(r.id));
  });

  const peso: Record<string, number> = {};
  const calcularPeso = (id: string, visitados: Set<string>): number => {
    if (visitados.has(id)) return 0;
    visitados.add(id);
    return (desbloquea[id] ?? []).reduce((s, hijo) => s + 1 + calcularPeso(hijo, visitados), 0);
  };
  ramos.forEach((r) => (peso[r.id] = calcularPeso(r.id, new Set())));

  return {
    malla,
    ramos,
    map,
    catalogo,
    desbloquea,
    prereqs,
    peso,
    semestresObjetivo: malla.semestresObjetivo,
    maxCreditosSemestre: malla.maxCreditosSemestre,
    tipos: malla.tipos ?? {},
    areas: malla.areas ?? {},
  };
}

/** Los prerrequisitos deben estar aprobados antes; la deuda de una práctica se cursa en paralelo. */
export function cumpleRequisitos(ramo: Ramo, completados: Set<string>, mismoSemestre: Set<string> = new Set()): boolean {
  if (!ramo.req.every((id) => completados.has(id))) return false;
  if (!ramo.reglaPractica) return true;
  const ev = evaluarReglaPractica(ramo, completados);
  return ev.ok && ev.deuda.every((id) => mismoSemestre.has(id));
}

interface EvaluacionPractica {
  ok: boolean;
  faltan: string[];
  deuda: string[];
  bloqueanPorSinDeuda: string[];
}

/**
 * Prácticas UDP: todo aprobado hasta "hastaSemestre"; se puede deber como máximo
 * "maxDeuda" ramos (que no estén en "sinDeuda") cursándolos en paralelo.
 */
export function evaluarReglaPractica(ramo: Ramo, completados: Set<string>): EvaluacionPractica {
  const regla = ramo.reglaPractica;
  if (!regla) return { ok: true, faltan: [], deuda: [], bloqueanPorSinDeuda: [] };
  const faltan = ramo.reqPractica.filter((id) => !completados.has(id));
  const sinDeuda = new Set(regla.sinDeuda ?? []);
  const ok = faltan.length <= (regla.maxDeuda ?? 1) && !faltan.some((id) => sinDeuda.has(id));
  return { ok, faltan, deuda: ok ? faltan : [], bloqueanPorSinDeuda: faltan.filter((id) => sinDeuda.has(id)) };
}

export interface EvaluacionTitulacion {
  ok: boolean;
  faltan: string[];
  /** Prácticas/pasantías pendientes: según reglamento EIT deben estar aprobadas antes de titularse. */
  practicasPendientes: string[];
  maxPendientes: number;
  viaNombre: string;
}

/**
 * Reglamento de Titulación EIT UDP (vigente desde 1-2023): evalúa cuántos ramos hasta S10
 * faltan por aprobar según la vía (Examen: máx. 2, Memoria: máx. 1, Taller Profesional: máx. 2, Paper: 0).
 * Las prácticas/pasantías profesionales deben estar aprobadas.
 */
export function evaluarReglaTitulacion(
  cur: Curriculum,
  completados: Set<string>,
  codigoVia?: string,
): EvaluacionTitulacion {
  const tit = cur.ramos.find((r) => r.viasTitulacion?.length);
  const vias = tit?.viasTitulacion ?? [];
  const via = codigoVia
    ? vias.find((v) => v.codigo.toUpperCase() === codigoVia.toUpperCase())
    : vias.reduce((mejor, v) => (v.maxPendientes > mejor.maxPendientes ? v : mejor), vias[0]);
  const maxPendientes = via?.maxPendientes ?? 0;
  const hasta = (tit?.semestre ?? 11) - 1;
  const pendientesRamos = cur.ramos.filter(
    (r) => r.id !== tit?.id && r.semestre >= 1 && r.semestre <= hasta && !completados.has(r.id),
  );
  const faltan = pendientesRamos.map((r) => r.id);
  const practicasPendientes = pendientesRamos.filter((r) => !!r.reglaPractica).map((r) => r.id);
  return {
    ok: faltan.length <= maxPendientes && practicasPendientes.length === 0,
    faltan,
    practicasPendientes,
    maxPendientes,
    viaNombre: via?.nombre ?? "Actividad de Titulación",
  };
}

// ── Congelaciones ──

/** Convierte el semestre académico en semestre calendario considerando las pausas. */
export function semestreCalendario(semestreAcademico: number, congelaciones: Congelacion[]): number {
  const s = Math.max(1, Math.trunc(semestreAcademico || 1));
  return s + congelaciones.filter((c) => c.desde <= s).reduce((t, c) => t + c.duracion, 0);
}

/**
 * Fecha de referencia para etiquetar y planificar semestres cuando ya terminó el 2.º semestre
 * (diciembre sin ramos en curso): proyecta el próximo semestre como 1.er semestre del año siguiente
 * y se promueve automáticamente a semestre en curso el 1 de marzo.
 */
export function fechaReferenciaPlan(sinRamosEnCurso: boolean, hoy = new Date()): Date {
  if (sinRamosEnCurso && hoy.getMonth() === 11) {
    return new Date(hoy.getFullYear() + 1, 0, 1);
  }
  return hoy;
}

/** Devuelve `{ anio, periodo }` (1 = 1.er sem. Mar–Jul, 2 = 2.º sem. Ago–Dic) de un semestre académico. */
export function calendarioDeSemestre(
  semestreActual: number,
  semestreObjetivo: number,
  congelaciones: Congelacion[],
  hoy = new Date(),
): { anio: number; periodo: 1 | 2 } {
  const mitad = hoy.getMonth() >= 6 ? 2 : 1; // julio en adelante: segundo semestre
  const indiceHoy = hoy.getFullYear() * 2 + (mitad - 1);
  const indice = indiceHoy + semestreCalendario(semestreObjetivo, congelaciones) - semestreCalendario(semestreActual, congelaciones);
  const anio = Math.floor(indice / 2);
  const periodo: 1 | 2 = (((indice % 2) + 2) % 2) === 0 ? 1 : 2;
  return { anio, periodo };
}

/**
 * true si inmediatamente después de `semestreObjetivo` viene el VERANO (Ene–Feb del año siguiente),
 * es decir, si `semestreObjetivo` cae en 2.º semestre calendario (Ago–Dic).
 * Después de un 1.er semestre (Mar–Jul) viene el intersemestre de invierno, NO verano.
 */
export function tieneVeranoDespues(
  semestreActual: number,
  semestreObjetivo: number,
  congelaciones: Congelacion[],
  hoy = new Date(),
): boolean {
  return calendarioDeSemestre(semestreActual, semestreObjetivo, congelaciones, hoy).periodo === 2;
}

/** Etiqueta calendario del verano que sigue a un 2.º semestre (ej. "Verano 2027 · Ene–Feb"). */
export function etiquetaVeranoDespues(
  semestreActual: number,
  semestrePrevio: number,
  congelaciones: Congelacion[],
  hoy = new Date(),
): string {
  const { anio } = calendarioDeSemestre(semestreActual, semestrePrevio, congelaciones, hoy);
  return `Verano ${anio + 1} · Ene–Feb`;
}

/** Convierte un semestre académico futuro en semestre calendario aproximado (marzo y agosto); las congelaciones lo atrasan. */
export function fechaEgreso(semestreActual: number, ultimoSemestre: number, congelaciones: Congelacion[], hoy = new Date()): string {
  const { anio, periodo } = calendarioDeSemestre(semestreActual, ultimoSemestre, congelaciones, hoy);
  return `${periodo === 1 ? "1.er" : "2.º"} semestre ${anio}`;
}

export function nombrePeriodoCalendario(semestreAcademico: number, congelaciones: Congelacion[]): string {
  return semestreCalendario(semestreAcademico, congelaciones) % 2 === 1 ? "1.er semestre del año" : "2.º semestre del año";
}

/**
 * Largo de la cadena de prerrequisitos pendientes que parte en cada ramo (1 = no desbloquea nada pendiente).
 * Los ramos en `omitirCosto` (ej. prácticas de verano que no consumen semestre regular) aportan 0 al largo.
 */
export function profundidades(
  cur: Curriculum,
  pendientes: Set<string>,
  omitirCosto?: ReadonlySet<string>,
): Record<string, number> {
  const memo: Record<string, number> = {};
  const prof = (id: string): number => {
    if (memo[id] !== undefined) return memo[id];
    const costo = omitirCosto?.has(id) ? 0 : 1;
    memo[id] = costo;
    let max = 0;
    (cur.desbloquea[id] ?? []).forEach((h) => pendientes.has(h) && (max = Math.max(max, prof(h))));
    return (memo[id] = costo + max);
  };
  pendientes.forEach(prof);
  return memo;
}

/**
 * Ruta crítica (como en el método CPM): la cadena más larga de prerrequisitos entre
 * los ramos pendientes. Su largo es el mínimo de semestres que te quedan.
 */
export function rutaCritica(cur: Curriculum, pendientes: Set<string>): string[] {
  const p = profundidades(cur, pendientes);
  const prof = (id: string) => p[id] ?? 1;
  let inicio: string | null = null;
  // La cadena parte de un ramo cuyos prerrequisitos pendientes ya no existen.
  pendientes.forEach((id) => {
    const ramo = cur.map[id];
    if (!ramo) return;
    const tienePadrePendiente = [...ramo.req, ...ramo.reqPractica].some((p) => pendientes.has(p));
    if (tienePadrePendiente) return;
    if (
      inicio === null ||
      prof(id) > prof(inicio) ||
      (prof(id) === prof(inicio) && ramo.semestre < (cur.map[inicio]?.semestre ?? 99))
    )
      inicio = id;
  });
  const cadena: string[] = [];
  let actual: string | null = inicio;
  while (actual) {
    cadena.push(actual);
    const hijos: string[] = (cur.desbloquea[actual] ?? []).filter((h) => pendientes.has(h) && !cadena.includes(h));
    if (hijos.length === 0) break;
    hijos.sort((a, b) => prof(b) - prof(a) || (cur.map[a]?.semestre ?? 0) - (cur.map[b]?.semestre ?? 0));
    actual = hijos[0];
  }
  return cadena;
}
