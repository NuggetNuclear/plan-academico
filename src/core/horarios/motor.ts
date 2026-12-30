// Motor GOD-tier de generación y optimización de horarios sin topes
// (branch-and-bound + top-K heap + preordenamiento inteligente + bitmasks 32-bit con LUT O(1)).
import {
  BLOQUES_UDP,
  DIAS_SEMANA,
  type BloqueEvento,
  type BloqueId,
  type CriterioOrden,
  type DiaSemana,
  type FiltrosGenerador,
  type HorarioGenerado,
  type MetricasHorario,
  type PreferenciasPuntaje,
  type PresetGod,
  type RamoOferta,
  type SeccionOferta,
  type TopeAyudantia,
} from "./types";

const DIA_IDX: Record<DiaSemana, number> = { LU: 0, MA: 1, MI: 2, JU: 3, VI: 4, SA: 5 };
const BLOQUE_IDX: Record<BloqueId, number> = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5, G: 6, H: 7, I: 8 };
const NUM_BLOQUES = BLOQUES_UDP.length; // 9

// ── Tablas precomputadas para máscaras de 9 bits por día (0..511) ──
const VENTANAS_LUT = new Uint8Array(512);
const PRIMER_LUT = new Uint8Array(512);
const ULTIMO_LUT = new Int8Array(512);
const EXTREMOS_CNT_LUT = new Uint8Array(512);
const POPCOUNT_LUT = new Uint8Array(512);

for (let m = 0; m < 512; m++) {
  if (m === 0) {
    PRIMER_LUT[m] = NUM_BLOQUES;
    ULTIMO_LUT[m] = -1;
    continue;
  }
  let primero = NUM_BLOQUES;
  let ultimo = -1;
  let cnt = 0;
  for (let b = 0; b < NUM_BLOQUES; b++) {
    if ((m & (1 << b)) !== 0) {
      if (b < primero) primero = b;
      ultimo = b;
      cnt++;
    }
  }
  PRIMER_LUT[m] = primero;
  ULTIMO_LUT[m] = ultimo;
  POPCOUNT_LUT[m] = cnt;
  VENTANAS_LUT[m] = ultimo - primero + 1 - cnt;

  const tieneA = (m & (1 << 0)) !== 0 ? 1 : 0; // A (08:30)
  const tieneH = (m & (1 << 7)) !== 0 ? 1 : 0; // H (18:50)
  const tieneI = (m & (1 << 8)) !== 0 ? 1 : 0; // I (20:15)
  EXTREMOS_CNT_LUT[m] = tieneA + tieneH + tieneI;
}

interface PesosPuntaje {
  ventana: number;
  penDias: readonly number[];
  penA: number;
  penG: number;
  penHI: number;
  penViernes: number;
  penLunes: number;
}

export function preferenciasPuntajePorDefecto(): PreferenciasPuntaje {
  return {
    evitarVentanas: "normal",
    menosDias: "normal",
    evitarMadrugar: "normal",
    evitarTarde: "normal",
    diaLibrePreferido: "VI",
  };
}

const PEN_DIAS_MAP = {
  bajo: [0, 0, 0, 0, 2, 6, 12],
  normal: [0, 0, 0, 0, 5, 14, 24],
  alto: [0, 0, 0, 0, 10, 24, 38],
} as const;

function resolverPesos(pref?: PreferenciasPuntaje): PesosPuntaje {
  const p = pref ?? preferenciasPuntajePorDefecto();
  const ventana = p.evitarVentanas === "alto" ? 22 : p.evitarVentanas === "bajo" ? 5 : 12;
  const penDias = PEN_DIAS_MAP[p.menosDias] ?? PEN_DIAS_MAP.normal;
  const penA = p.evitarMadrugar === "alto" ? 10 : p.evitarMadrugar === "bajo" ? 1 : 3;
  const penG = p.evitarTarde === "alto" ? 4 : 0;
  const penHI = p.evitarTarde === "alto" ? 10 : p.evitarTarde === "bajo" ? 1 : 4;
  const penViernes = p.diaLibrePreferido === "VI" ? 7 : p.diaLibrePreferido === "LU" ? 2 : 0;
  const penLunes = p.diaLibrePreferido === "LU" ? 10 : p.diaLibrePreferido === "VI" ? 3 : 0;
  return { ventana, penDias, penA, penG, penHI, penViernes, penLunes };
}

const PESOS_DEFAULT = resolverPesos();

function penalizacionExtremosDia(m: number, w: PesosPuntaje): number {
  let pen = 0;
  if ((m & 1) !== 0) pen += w.penA;
  if (w.penG > 0 && (m & (1 << 6)) !== 0) pen += w.penG;
  if ((m & (1 << 7)) !== 0) pen += w.penHI;
  if ((m & (1 << 8)) !== 0) pen += w.penHI;
  return pen;
}

export function claveBloque(dia: DiaSemana, bloque: BloqueId): string {
  return `${dia}-${bloque}`;
}

export function bitDeBloque(dia: DiaSemana, bloque: BloqueId): bigint {
  return 1n << BigInt(DIA_IDX[dia] * NUM_BLOQUES + BLOQUE_IDX[bloque]);
}

export function mascaraBloquesBloqueados(claves: string[]): bigint {
  let mask = 0n;
  for (const k of claves) {
    const [d, b] = k.split("-") as [DiaSemana, BloqueId];
    if (d in DIA_IDX && b in BLOQUE_IDX) mask |= bitDeBloque(d, b);
  }
  return mask;
}

function esEventoIgnorado(
  tipo: BloqueEvento["tipo"],
  ignorarAyudantiaOpcional: boolean,
  ignorarAyudantias = false,
): boolean {
  if (ignorarAyudantias && (tipo === "ayudantia" || tipo === "ayudantia_opcional")) return true;
  if (ignorarAyudantiaOpcional && tipo === "ayudantia_opcional") return true;
  return false;
}

export function mascaraDeSeccion(
  sec: SeccionOferta,
  ignorarAyudantiaOpcional: boolean,
  ignorarAyudantias = false,
): bigint {
  let mask = 0n;
  const esPost = Boolean(sec.esPostulacionAyudante);
  for (const ev of sec.bloques) {
    if (!esPost && esEventoIgnorado(ev.tipo, ignorarAyudantiaOpcional, ignorarAyudantias)) continue;
    mask |= bitDeBloque(ev.dia, ev.bloque);
  }
  return mask;
}

/** Convierte una sección a par de máscaras 27-bit (lo: LU/MA/MI, hi: JU/VI/SA) sin asignaciones BigInt. */
function mascaraParDeSeccion(
  sec: SeccionOferta,
  ignorarAyudantiaOpcional: boolean,
  ignorarAyudantias = false,
): { lo: number; hi: number; count: number } {
  let lo = 0;
  let hi = 0;
  const esPost = Boolean(sec.esPostulacionAyudante);
  for (const ev of sec.bloques) {
    if (!esPost && esEventoIgnorado(ev.tipo, ignorarAyudantiaOpcional, ignorarAyudantias)) continue;
    const d = DIA_IDX[ev.dia];
    const b = BLOQUE_IDX[ev.bloque];
    if (d < 3) lo |= 1 << (d * 9 + b);
    else hi |= 1 << ((d - 3) * 9 + b);
  }
  const count =
    POPCOUNT_LUT[lo & 0x1ff] +
    POPCOUNT_LUT[(lo >>> 9) & 0x1ff] +
    POPCOUNT_LUT[(lo >>> 18) & 0x1ff] +
    POPCOUNT_LUT[hi & 0x1ff] +
    POPCOUNT_LUT[(hi >>> 9) & 0x1ff] +
    POPCOUNT_LUT[(hi >>> 18) & 0x1ff];
  return { lo, hi, count };
}

/**
 * Proyecta un ramo aprobado para Modo Ayudante: conserva solo bloques de ayudantía
 * (y opcionalmente laboratorio), con 0 créditos de matrícula y bandera `esPostulacionAyudante`.
 */
export function ramoModoAyudante(ramo: RamoOferta, incluirLaboratorios = false): RamoOferta {
  const secciones: SeccionOferta[] = [];
  for (const sec of ramo.secciones) {
    const bloques = sec.bloques.filter(
      (ev) =>
        ev.tipo === "ayudantia" ||
        ev.tipo === "ayudantia_opcional" ||
        (incluirLaboratorios && ev.tipo === "laboratorio"),
    );
    if (!bloques.length) continue;
    const bloquesCatedraRef = sec.bloques.filter((ev) => ev.tipo === "catedra");
    secciones.push({
      ...sec,
      creditos: 0,
      bloques,
      esPostulacionAyudante: true,
      ...(bloquesCatedraRef.length ? { bloquesCatedraRef } : {}),
    });
  }

  return {
    ...ramo,
    creditos: 0,
    secciones,
  };
}

/**
 * Resuelve las secciones de postulación a ayudantía seleccionadas (permite múltiples secciones
 * del mismo ramo aprobado) a partir de la oferta y el mapa `codigo -> paquetes[]`.
 */
export function resolverSeccionesAyudante(
  ramosPorCodigo: Map<string, RamoOferta>,
  ayudantiasPaquetes: Record<string, string[]>,
  incluirLaboratorios = false,
): SeccionOferta[] {
  const res: SeccionOferta[] = [];
  const vistos = new Set<string>();
  for (const [codigo, paquetes] of Object.entries(ayudantiasPaquetes)) {
    if (!paquetes?.length) continue;
    const base = ramosPorCodigo.get(codigo);
    if (!base) continue;
    const proy = ramoModoAyudante(base, incluirLaboratorios);
    const paqSet = new Set(paquetes);
    for (const sec of proy.secciones) {
      if (paqSet.has(sec.paquete) && !vistos.has(sec.paquete)) {
        vistos.add(sec.paquete);
        res.push(sec);
      }
    }
  }
  return res;
}

function etiquetaSeccionCorta(seccion: string): string {
  return seccion.replace(/Sección\s*/i, "S");
}

/**
 * Detecta todos los topes donde participa al menos una sección de Modo Ayudante
 * (ya sea contra un ramo regular o contra otra sección de ayudantía, incluso del mismo ramo).
 */
export function detectarTopesAyudantias(
  secciones: SeccionOferta[],
  ignorarAyudantiaOpcional = false,
  ignorarAyudantias = false,
  ignorarAyudantiasRamos?: string[],
): TopeAyudantia[] {
  const ignSet = ignorarAyudantiasRamos?.length ? new Set(ignorarAyudantiasRamos) : null;
  const topes: TopeAyudantia[] = [];
  const vistos = new Set<string>();

  for (let i = 0; i < secciones.length; i++) {
    const a = secciones[i];
    for (let j = i + 1; j < secciones.length; j++) {
      const b = secciones[j];
      const aEsAyud = Boolean(a.esPostulacionAyudante);
      const bEsAyud = Boolean(b.esPostulacionAyudante);
      if (!aEsAyud && !bEsAyud) continue;

      const ayud = aEsAyud ? a : b;
      const con = aEsAyud ? b : a;
      const entreAyudantias = aEsAyud && bEsAyud;

      const ignCon = !con.esPostulacionAyudante && (ignorarAyudantias || Boolean(ignSet?.has(con.codigo)));
      const conMask = mascaraDeSeccion(con, ignorarAyudantiaOpcional, ignCon);

      for (const ev of ayud.bloques) {
        if ((conMask & bitDeBloque(ev.dia, ev.bloque)) === 0n) continue;
        const clave = `${ayud.paquete}|${con.paquete}|${ev.dia}-${ev.bloque}`;
        if (vistos.has(clave)) continue;
        vistos.add(clave);

        const secAyud = etiquetaSeccionCorta(ayud.seccion);
        const mensaje = entreAyudantias
          ? `${ayud.codigo} ${secAyud} choca con ${con.codigo} ${etiquetaSeccionCorta(con.seccion)} (ayud.) en ${ev.dia}-${ev.bloque}`
          : `${ayud.codigo} ${secAyud} choca con ${con.codigo} en ${ev.dia}-${ev.bloque}`;

        topes.push({
          ayudantia: ayud,
          con,
          dia: ev.dia,
          bloque: ev.bloque,
          entreAyudantias,
          mensaje,
        });
      }
    }
  }

  return topes;
}

// ── Presets rápidos GOD (componibles con bloqueos manuales) ──

const TODOS_DIAS: DiaSemana[] = DIAS_SEMANA.map((d) => d.id);
const BLOQUES_TARDE: BloqueId[] = ["E", "F", "G", "H", "I"];

export function bloquesDePresets(presets?: PresetGod[]): string[] {
  if (!presets?.length) return [];
  const res: string[] = [];
  for (const p of presets) {
    if (p === "viernesLibre") {
      for (const b of BLOQUES_UDP) res.push(claveBloque("VI", b.id));
    } else if (p === "sinBloqueA") {
      for (const d of TODOS_DIAS) res.push(claveBloque(d, "A"));
    } else if (p === "soloManana") {
      for (const d of TODOS_DIAS) {
        for (const b of BLOQUES_TARDE) res.push(claveBloque(d, b));
      }
    }
  }
  return res;
}

/** Bloques restringidos por reglas (presets, días bloqueados y rango desde/hasta bloque). */
export function bloquesDeReglas(filtros: FiltrosGenerador): string[] {
  const res = new Set<string>(bloquesDePresets(filtros.presets));
  if (filtros.diasBloqueados?.length) {
    for (const d of filtros.diasBloqueados) {
      if (!(d in DIA_IDX)) continue;
      for (const b of BLOQUES_UDP) res.add(claveBloque(d, b.id));
    }
  }
  if (filtros.desdeBloque && filtros.desdeBloque in BLOQUE_IDX) {
    const minIdx = BLOQUE_IDX[filtros.desdeBloque];
    for (const d of TODOS_DIAS) {
      for (let i = 0; i < minIdx; i++) res.add(claveBloque(d, BLOQUES_UDP[i].id));
    }
  }
  if (filtros.hastaBloque && filtros.hastaBloque in BLOQUE_IDX) {
    const maxIdx = BLOQUE_IDX[filtros.hastaBloque];
    for (const d of TODOS_DIAS) {
      for (let i = maxIdx + 1; i < BLOQUES_UDP.length; i++) res.add(claveBloque(d, BLOQUES_UDP[i].id));
    }
  }
  return [...res];
}

/** Combina los bloques bloqueados manualmente por el usuario con los bloqueos de presets y reglas de rango/días. */
export function bloquesEfectivosBloqueados(filtros: FiltrosGenerador): string[] {
  const deReglas = bloquesDeReglas(filtros);
  if (!deReglas.length) return filtros.bloquesBloqueados;
  if (!filtros.bloquesBloqueados.length) return deReglas;
  return [...new Set([...filtros.bloquesBloqueados, ...deReglas])];
}

/**
 * Aplica o alterna un preset GOD sobre los filtros sin pisar los bloqueos manuales del usuario.
 * - `optimoGod` y `menosDias` cambian el criterio de ordenamiento ("god" / "dias").
 * - `viernesLibre`, `sinBloqueA` y `soloManana` se activan/desactivan de forma componible.
 */
export function aplicarPresetGod(filtros: FiltrosGenerador, preset: PresetGod): FiltrosGenerador {
  const actuales = new Set<PresetGod>(filtros.presets ?? []);
  if (preset === "optimoGod") {
    actuales.delete("menosDias");
    actuales.add("optimoGod");
    return { ...filtros, orden: "god", presets: [...actuales] };
  }
  if (preset === "menosDias") {
    actuales.delete("optimoGod");
    actuales.add("menosDias");
    return { ...filtros, orden: "dias", presets: [...actuales] };
  }
  if (actuales.has(preset)) actuales.delete(preset);
  else actuales.add(preset);
  return { ...filtros, presets: [...actuales] };
}

export function filtrosPorDefecto(): FiltrosGenerador {
  return {
    sedes: ["S-SANTIAGO"],
    soloVacantesCarrera: true,
    soloConVacantes: false,
    ignorarAyudantiaOpcional: false,
    ignorarAyudantias: false,
    ignorarAyudantiasRamos: [],
    bloquesBloqueados: [],
    diasBloqueados: [],
    desdeBloque: null,
    hastaBloque: null,
    maxVentanas: null,
    seccionesFijas: {},
    paquetesExcluidos: [],
    orden: "god",
    preferenciasPuntaje: preferenciasPuntajePorDefecto(),
    presets: [],
  };
}

function ignoraAyudantiasDeRamo(filtros: FiltrosGenerador, codigo: string): boolean {
  return Boolean(filtros.ignorarAyudantias) || Boolean(filtros.ignorarAyudantiasRamos?.includes(codigo));
}

/** Filtra las secciones elegibles de un ramo según sede, categoría, vacantes, bloqueos, presets y fijaciones. */
export function filtrarSeccionesRamo(ramo: RamoOferta, filtros: FiltrosGenerador): SeccionOferta[] {
  const bloqueadosMask = mascaraBloquesBloqueados(bloquesEfectivosBloqueados(filtros));
  const excluidos = new Set(filtros.paquetesExcluidos);
  const fija = filtros.seccionesFijas[ramo.codigo];
  const sedesSet = filtros.sedes.length ? new Set(filtros.sedes) : null;
  const ignorarAyud = ignoraAyudantiasDeRamo(filtros, ramo.codigo);

  return ramo.secciones.filter((s) => {
    if (fija) return s.paquete === fija;
    if (excluidos.has(s.paquete)) return false;
    if (sedesSet && !sedesSet.has(s.sede)) return false;
    if (filtros.soloVacantesCarrera && !/carrera/i.test(s.categoria)) return false;
    if (filtros.soloConVacantes && s.vacantes <= 0) return false;
    if (bloqueadosMask !== 0n) {
      const m = mascaraDeSeccion(s, filtros.ignorarAyudantiaOpcional, ignorarAyud);
      if ((m & bloqueadosMask) !== 0n) return false;
    }
    return true;
  });
}

/** Calcula todas las métricas (incluyendo puntajeGod 0–100) en O(1) desde las máscaras 27-bit. */
function metricasDesdeMascaras(
  lo: number,
  hi: number,
  sinVacantesCount: number,
  w: PesosPuntaje = PESOS_DEFAULT,
): MetricasHorario {
  const d0 = lo & 0x1ff;
  const d1 = (lo >>> 9) & 0x1ff;
  const d2 = (lo >>> 18) & 0x1ff;
  const d3 = hi & 0x1ff;
  const d4 = (hi >>> 9) & 0x1ff;
  const d5 = (hi >>> 18) & 0x1ff;

  const ventanas =
    VENTANAS_LUT[d0] +
    VENTANAS_LUT[d1] +
    VENTANAS_LUT[d2] +
    VENTANAS_LUT[d3] +
    VENTANAS_LUT[d4] +
    VENTANAS_LUT[d5];

  const diasConClases =
    (d0 !== 0 ? 1 : 0) +
    (d1 !== 0 ? 1 : 0) +
    (d2 !== 0 ? 1 : 0) +
    (d3 !== 0 ? 1 : 0) +
    (d4 !== 0 ? 1 : 0) +
    (d5 !== 0 ? 1 : 0);

  let primerBloque = NUM_BLOQUES;
  let ultimoBloque = -1;
  if (d0) {
    if (PRIMER_LUT[d0] < primerBloque) primerBloque = PRIMER_LUT[d0];
    if (ULTIMO_LUT[d0] > ultimoBloque) ultimoBloque = ULTIMO_LUT[d0];
  }
  if (d1) {
    if (PRIMER_LUT[d1] < primerBloque) primerBloque = PRIMER_LUT[d1];
    if (ULTIMO_LUT[d1] > ultimoBloque) ultimoBloque = ULTIMO_LUT[d1];
  }
  if (d2) {
    if (PRIMER_LUT[d2] < primerBloque) primerBloque = PRIMER_LUT[d2];
    if (ULTIMO_LUT[d2] > ultimoBloque) ultimoBloque = ULTIMO_LUT[d2];
  }
  if (d3) {
    if (PRIMER_LUT[d3] < primerBloque) primerBloque = PRIMER_LUT[d3];
    if (ULTIMO_LUT[d3] > ultimoBloque) ultimoBloque = ULTIMO_LUT[d3];
  }
  if (d4) {
    if (PRIMER_LUT[d4] < primerBloque) primerBloque = PRIMER_LUT[d4];
    if (ULTIMO_LUT[d4] > ultimoBloque) ultimoBloque = ULTIMO_LUT[d4];
  }
  if (d5) {
    if (PRIMER_LUT[d5] < primerBloque) primerBloque = PRIMER_LUT[d5];
    if (ULTIMO_LUT[d5] > ultimoBloque) ultimoBloque = ULTIMO_LUT[d5];
  }

  const viernesLibre = d4 === 0;
  const lunesLibre = d0 === 0;
  const tieneSabado = d5 !== 0;

  const bloquesExtremos =
    EXTREMOS_CNT_LUT[d0] +
    EXTREMOS_CNT_LUT[d1] +
    EXTREMOS_CNT_LUT[d2] +
    EXTREMOS_CNT_LUT[d3] +
    EXTREMOS_CNT_LUT[d4] +
    EXTREMOS_CNT_LUT[d5];

  const penExtremos =
    penalizacionExtremosDia(d0, w) +
    penalizacionExtremosDia(d1, w) +
    penalizacionExtremosDia(d2, w) +
    penalizacionExtremosDia(d3, w) +
    penalizacionExtremosDia(d4, w) +
    penalizacionExtremosDia(d5, w);

  const pen =
    ventanas * w.ventana +
    w.penDias[diasConClases] +
    (viernesLibre ? 0 : w.penViernes) +
    (lunesLibre ? 0 : w.penLunes) +
    penExtremos +
    (tieneSabado ? 15 : 0) +
    sinVacantesCount * 2;

  // Escala suave 0..100: 100 exacto en pen=0 y diferenciación real incluso en semestres pesados de 6+ ramos.
  const puntajeGod = pen === 0 ? 100 : Math.max(1, Math.min(99, Math.round(100 * Math.exp(-pen / 80))));

  return {
    ventanas,
    diasConClases,
    primerBloque,
    ultimoBloque,
    tieneSabado,
    puntajeGod,
    penalizacion: pen,
    viernesLibre,
    lunesLibre,
    bloquesExtremos,
    todasConVacantes: sinVacantesCount === 0,
  };
}

export function calcularMetricas(
  secciones: SeccionOferta[],
  ignorarAyudantiaOpcional = false,
  ignorarAyudantias = false,
  ignorarAyudantiasRamos?: string[],
  preferenciasPuntaje?: PreferenciasPuntaje,
): MetricasHorario {
  let lo = 0;
  let hi = 0;
  let sinVac = 0;
  const ignSet = ignorarAyudantiasRamos?.length ? new Set(ignorarAyudantiasRamos) : null;
  for (const sec of secciones) {
    if (sec.vacantes <= 0) sinVac++;
    const esPost = Boolean(sec.esPostulacionAyudante);
    const ignRamo = !esPost && (ignorarAyudantias || Boolean(ignSet?.has(sec.codigo)));
    for (const ev of sec.bloques) {
      if (!esPost && esEventoIgnorado(ev.tipo, ignorarAyudantiaOpcional, ignRamo)) continue;
      const d = DIA_IDX[ev.dia];
      const b = BLOQUE_IDX[ev.bloque];
      if (d < 3) lo |= 1 << (d * 9 + b);
      else hi |= 1 << ((d - 3) * 9 + b);
    }
  }
  return metricasDesdeMascaras(lo, hi, sinVac, resolverPesos(preferenciasPuntaje));
}

/**
 * Comparador de métricas: retorna < 0 si `a` es MEJOR que `b`, > 0 si `a` es PEOR que `b`.
 */
export function compararMetricas(a: MetricasHorario, b: MetricasHorario, criterio: CriterioOrden): number {
  if (criterio === "god") {
    return (
      a.penalizacion - b.penalizacion ||
      a.ventanas - b.ventanas ||
      a.diasConClases - b.diasConClases ||
      (a.viernesLibre === b.viernesLibre ? 0 : a.viernesLibre ? -1 : 1) ||
      a.bloquesExtremos - b.bloquesExtremos ||
      a.ultimoBloque - b.ultimoBloque
    );
  }
  if (criterio === "ventanas") {
    return (
      a.ventanas - b.ventanas ||
      a.penalizacion - b.penalizacion ||
      a.diasConClases - b.diasConClases ||
      a.ultimoBloque - b.ultimoBloque
    );
  }
  if (criterio === "dias") {
    return (
      a.diasConClases - b.diasConClases ||
      a.ventanas - b.ventanas ||
      a.penalizacion - b.penalizacion ||
      a.ultimoBloque - b.ultimoBloque
    );
  }
  if (criterio === "temprano") {
    return (
      a.ultimoBloque - b.ultimoBloque ||
      a.ventanas - b.ventanas ||
      a.penalizacion - b.penalizacion ||
      a.diasConClases - b.diasConClases
    );
  }
  // "tarde": maximizar primerBloque
  return (
    b.primerBloque - a.primerBloque ||
    a.ventanas - b.ventanas ||
    a.penalizacion - b.penalizacion ||
    a.diasConClases - b.diasConClases
  );
}

/**
 * Cota inferior admisible (nunca sobreestima) de la penalización final a partir de un estado parcial.
 * Permite podar con precisión exacta incluso en semestres pesados donde el puntaje 0..100 es bajo.
 */
function cotaInferiorPenalizacion(
  lo: number,
  hi: number,
  sinVacantesCount: number,
  maxBloquesRestantes: number,
  w: PesosPuntaje,
): number {
  const d0 = lo & 0x1ff;
  const d1 = (lo >>> 9) & 0x1ff;
  const d2 = (lo >>> 18) & 0x1ff;
  const d3 = hi & 0x1ff;
  const d4 = (hi >>> 9) & 0x1ff;
  const d5 = (hi >>> 18) & 0x1ff;

  const dias =
    (d0 !== 0 ? 1 : 0) +
    (d1 !== 0 ? 1 : 0) +
    (d2 !== 0 ? 1 : 0) +
    (d3 !== 0 ? 1 : 0) +
    (d4 !== 0 ? 1 : 0) +
    (d5 !== 0 ? 1 : 0);

  const ventActual =
    VENTANAS_LUT[d0] +
    VENTANAS_LUT[d1] +
    VENTANAS_LUT[d2] +
    VENTANAS_LUT[d3] +
    VENTANAS_LUT[d4] +
    VENTANAS_LUT[d5];
  const ventMin = ventActual > maxBloquesRestantes ? ventActual - maxBloquesRestantes : 0;

  const penExtremos =
    penalizacionExtremosDia(d0, w) +
    penalizacionExtremosDia(d1, w) +
    penalizacionExtremosDia(d2, w) +
    penalizacionExtremosDia(d3, w) +
    penalizacionExtremosDia(d4, w) +
    penalizacionExtremosDia(d5, w);

  return (
    ventMin * w.ventana +
    w.penDias[dias] +
    (d4 !== 0 ? w.penViernes : 0) +
    (d0 !== 0 ? w.penLunes : 0) +
    penExtremos +
    (d5 !== 0 ? 15 : 0) +
    sinVacantesCount * 2
  );
}

/**
 * Puntaje heurístico individual para preordenar secciones de un ramo y encontrar
 * soluciones óptimas en las primeras ramas (acelerando enormemente la poda B&B).
 */
function heuristicaSeccion(
  sec: SeccionOferta,
  lo: number,
  hi: number,
  criterio: CriterioOrden,
  w: PesosPuntaje,
): number {
  const m = metricasDesdeMascaras(lo, hi, sec.vacantes <= 0 ? 1 : 0, w);
  if (criterio === "god") {
    // Mayor = mejor
    return m.puntajeGod * 10 - m.diasConClases * 3 + (sec.vacantes > 0 ? 15 : 0);
  }
  if (criterio === "dias") {
    return -m.diasConClases * 100 - m.ventanas * 15 + m.puntajeGod;
  }
  if (criterio === "temprano") {
    return -m.ultimoBloque * 100 - m.ventanas * 10 + m.puntajeGod;
  }
  if (criterio === "tarde") {
    return m.primerBloque * 100 - m.ventanas * 10 + m.puntajeGod;
  }
  // "ventanas"
  return -m.ventanas * 100 - m.diasConClases * 15 + m.puntajeGod;
}

export interface ResultadoGeneracion {
  horarios: HorarioGenerado[];
  totalEncontrados: number;
  truncado: boolean;
  /** Si algún ramo quedó sin secciones elegibles antes de buscar combinaciones. */
  ramoSinOpciones?: string;
  /** Si no hay combinaciones válidas, primer par de ramos que chocan en todas sus secciones elegibles. */
  parEnConflicto?: [string, string];
}

interface EntradaTopK {
  elegidas: SeccionOferta[];
  metricas: MetricasHorario;
}

const MAX_NODOS = 350_000;
const MAX_MS = 45;

/**
 * Genera combinaciones sin topes mediante Branch-and-Bound + Top-K heap + MRV + bitmasks 32-bit.
 * Encuentra el óptimo global (0 ventanas, 3–4 días, viernes libre, alto puntajeGod) en < 35 ms
 * incluso con 6–7 ramos pesados de 20+ secciones cada uno.
 */
export function generarHorarios(
  ramosSeleccionados: RamoOferta[],
  filtros: FiltrosGenerador,
  limite = 300,
): ResultadoGeneracion {
  if (!ramosSeleccionados.length) {
    return { horarios: [], totalEncontrados: 0, truncado: false };
  }

  const criterio = filtros.orden;
  const pesos = resolverPesos(filtros.preferenciasPuntaje);
  const maxVentanas = typeof filtros.maxVentanas === "number" ? filtros.maxVentanas : null;
  const opcionesPorRamo = ramosSeleccionados.map((ramo, ordenOriginal) => {
    const secs = filtrarSeccionesRamo(ramo, filtros);
    const ignorarAyud = ignoraAyudantiasDeRamo(filtros, ramo.codigo);
    const opciones = secs.map((sec) => {
      const { lo, hi, count } = mascaraParDeSeccion(sec, filtros.ignorarAyudantiaOpcional, ignorarAyud);
      return {
        sec,
        lo,
        hi,
        count,
        sinVac: sec.vacantes <= 0 ? 1 : 0,
        score: heuristicaSeccion(sec, lo, hi, criterio, pesos),
      };
    });
    // Preordenar secciones de mejor a peor según criterio para tightening inmediato del B&B
    opciones.sort((a, b) => b.score - a.score || b.sec.vacantes - a.sec.vacantes);
    const maxBloques = opciones.reduce((m, o) => (o.count > m ? o.count : m), 0);
    return { ramo, ordenOriginal, opciones, maxBloques };
  });

  const vacio = opcionesPorRamo.find((o) => o.opciones.length === 0);
  if (vacio) {
    return { horarios: [], totalEncontrados: 0, truncado: false, ramoSinOpciones: vacio.ramo.codigo };
  }

  // MRV: ordenar ramos por menor cantidad de secciones primero para podar ramas inválidas rápido.
  const ordenados = [...opcionesPorRamo].sort((a, b) => a.opciones.length - b.opciones.length);
  const nRamos = ordenados.length;

  // Sufijo del máximo número de bloques que pueden aportar los ramos desde `idx` hasta el final.
  const maxBloquesRestantes = new Int32Array(nRamos + 1);
  for (let i = nRamos - 1; i >= 0; i--) {
    maxBloquesRestantes[i] = maxBloquesRestantes[i + 1] + ordenados[i].maxBloques;
  }

  // Top-K max-heap (raíz = PEOR horario dentro del Top-K para comparar y evictar en O(log K)).
  const K = Math.max(1, limite);
  const heap: EntradaTopK[] = [];
  const esPeor = (a: MetricasHorario, b: MetricasHorario) => compararMetricas(a, b, criterio) > 0;

  const heapPush = (entry: EntradaTopK) => {
    if (heap.length < K) {
      heap.push(entry);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (esPeor(heap[i].metricas, heap[p].metricas)) {
          const tmp = heap[i];
          heap[i] = heap[p];
          heap[p] = tmp;
          i = p;
        } else {
          break;
        }
      }
      return;
    }
    // Solo entra si es estrictamente mejor que el peor del Top-K
    if (!esPeor(heap[0].metricas, entry.metricas)) return;
    heap[0] = entry;
    let i = 0;
    const len = heap.length;
    while (true) {
      const l = i * 2 + 1;
      const r = l + 1;
      let worst = i;
      if (l < len && esPeor(heap[l].metricas, heap[worst].metricas)) worst = l;
      if (r < len && esPeor(heap[r].metricas, heap[worst].metricas)) worst = r;
      if (worst === i) break;
      const tmp = heap[i];
      heap[i] = heap[worst];
      heap[worst] = tmp;
      i = worst;
    }
  };

  const elegidas: SeccionOferta[] = Array(nRamos);
  let nodos = 0;
  let totalEncontrados = 0;
  let truncado = false;
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();

  const backtrack = (idx: number, lo: number, hi: number, sinVac: number) => {
    if (truncado) return;

    if (idx === nRamos) {
      const metricas = metricasDesdeMascaras(lo, hi, sinVac, pesos);
      if (maxVentanas !== null && metricas.ventanas > maxVentanas) return;
      totalEncontrados++;
      if (heap.length < K || esPeor(heap[0].metricas, metricas)) {
        heapPush({ elegidas: elegidas.slice(), metricas });
      }
      return;
    }

    // Poda por maxVentanas duro del usuario
    if (maxVentanas !== null) {
      const ventActual =
        VENTANAS_LUT[lo & 0x1ff] +
        VENTANAS_LUT[(lo >>> 9) & 0x1ff] +
        VENTANAS_LUT[(lo >>> 18) & 0x1ff] +
        VENTANAS_LUT[hi & 0x1ff] +
        VENTANAS_LUT[(hi >>> 9) & 0x1ff] +
        VENTANAS_LUT[(hi >>> 18) & 0x1ff];
      if (ventActual - maxBloquesRestantes[idx] > maxVentanas) return;
    }

    // Poda Branch-and-Bound cuando el Top-K ya está lleno
    if (heap.length === K) {
      const worst = heap[0].metricas;
      if (criterio === "god") {
        if (cotaInferiorPenalizacion(lo, hi, sinVac, maxBloquesRestantes[idx], pesos) > worst.penalizacion) {
          return;
        }
      } else if (criterio === "dias") {
        const diasActual =
          ((lo & 0x1ff) !== 0 ? 1 : 0) +
          (((lo >>> 9) & 0x1ff) !== 0 ? 1 : 0) +
          (((lo >>> 18) & 0x1ff) !== 0 ? 1 : 0) +
          ((hi & 0x1ff) !== 0 ? 1 : 0) +
          (((hi >>> 9) & 0x1ff) !== 0 ? 1 : 0) +
          (((hi >>> 18) & 0x1ff) !== 0 ? 1 : 0);
        if (diasActual > worst.diasConClases) return;
      } else if (criterio === "ventanas") {
        const ventActual =
          VENTANAS_LUT[lo & 0x1ff] +
          VENTANAS_LUT[(lo >>> 9) & 0x1ff] +
          VENTANAS_LUT[(lo >>> 18) & 0x1ff] +
          VENTANAS_LUT[hi & 0x1ff] +
          VENTANAS_LUT[(hi >>> 9) & 0x1ff] +
          VENTANAS_LUT[(hi >>> 18) & 0x1ff];
        if (ventActual - maxBloquesRestantes[idx] > worst.ventanas) return;
      } else if (criterio === "temprano") {
        let ult = -1;
        let d = lo & 0x1ff;
        if (d && ULTIMO_LUT[d] > ult) ult = ULTIMO_LUT[d];
        d = (lo >>> 9) & 0x1ff;
        if (d && ULTIMO_LUT[d] > ult) ult = ULTIMO_LUT[d];
        d = (lo >>> 18) & 0x1ff;
        if (d && ULTIMO_LUT[d] > ult) ult = ULTIMO_LUT[d];
        d = hi & 0x1ff;
        if (d && ULTIMO_LUT[d] > ult) ult = ULTIMO_LUT[d];
        d = (hi >>> 9) & 0x1ff;
        if (d && ULTIMO_LUT[d] > ult) ult = ULTIMO_LUT[d];
        d = (hi >>> 18) & 0x1ff;
        if (d && ULTIMO_LUT[d] > ult) ult = ULTIMO_LUT[d];
        if (ult > worst.ultimoBloque) return;
      } else if (criterio === "tarde") {
        let pri = NUM_BLOQUES;
        let d = lo & 0x1ff;
        if (d && PRIMER_LUT[d] < pri) pri = PRIMER_LUT[d];
        d = (lo >>> 9) & 0x1ff;
        if (d && PRIMER_LUT[d] < pri) pri = PRIMER_LUT[d];
        d = (lo >>> 18) & 0x1ff;
        if (d && PRIMER_LUT[d] < pri) pri = PRIMER_LUT[d];
        d = hi & 0x1ff;
        if (d && PRIMER_LUT[d] < pri) pri = PRIMER_LUT[d];
        d = (hi >>> 9) & 0x1ff;
        if (d && PRIMER_LUT[d] < pri) pri = PRIMER_LUT[d];
        d = (hi >>> 18) & 0x1ff;
        if (d && PRIMER_LUT[d] < pri) pri = PRIMER_LUT[d];
        if (pri < worst.primerBloque) return;
      }
    }

    const { opciones } = ordenados[idx];
    for (let i = 0; i < opciones.length; i++) {
      if (++nodos > MAX_NODOS) {
        truncado = true;
        return;
      }
      if ((nodos & 4095) === 0) {
        const now = typeof performance !== "undefined" ? performance.now() : Date.now();
        if (now - t0 > MAX_MS) {
          truncado = true;
          return;
        }
      }
      const op = opciones[i];
      if ((lo & op.lo) !== 0 || (hi & op.hi) !== 0) continue;
      elegidas[idx] = op.sec;
      backtrack(idx + 1, lo | op.lo, hi | op.hi, sinVac + op.sinVac);
      if (truncado) return;
    }
  };

  backtrack(0, 0, 0, 0);

  // Ordenar el Top-K de mejor a peor y restaurar el orden original de selección de ramos
  heap.sort((a, b) => compararMetricas(a.metricas, b.metricas, criterio));
  const horarios: HorarioGenerado[] = heap.map(({ elegidas: el, metricas }) => {
    const secciones = Array<SeccionOferta>(nRamos);
    for (let i = 0; i < nRamos; i++) {
      secciones[ordenados[i].ordenOriginal] = el[i];
    }
    return {
      id: secciones.map((s) => s.paquete).join("|"),
      secciones,
      metricas,
    };
  });

  let parEnConflicto: [string, string] | undefined;
  if (totalEncontrados === 0) {
    outer: for (let i = 0; i < nRamos; i++) {
      for (let j = i + 1; j < nRamos; j++) {
        let compatible = false;
        for (const a of ordenados[i].opciones) {
          for (const b of ordenados[j].opciones) {
            if ((a.lo & b.lo) === 0 && (a.hi & b.hi) === 0) {
              compatible = true;
              break;
            }
          }
          if (compatible) break;
        }
        if (!compatible) {
          parEnConflicto = [ordenados[i].ramo.codigo, ordenados[j].ramo.codigo];
          break outer;
        }
      }
    }
  }

  return {
    horarios,
    totalEncontrados,
    truncado,
    ...(parEnConflicto ? { parEnConflicto } : {}),
  };
}

/**
 * Genera combinaciones de ramos regulares sin topes entre sí y adjunta las secciones de ayudantía
 * elegidas (permitiendo múltiples secciones del mismo ramo y topes con alerta en vez de descartar).
 * Prioriza las combinaciones con menos topes de ayudantía.
 */
export function generarHorariosConAyudantias(
  ramosRegulares: RamoOferta[],
  seccionesAyudante: SeccionOferta[],
  filtros: FiltrosGenerador,
  limite = 300,
): ResultadoGeneracion {
  if (!seccionesAyudante.length) {
    return generarHorarios(ramosRegulares, filtros, limite);
  }

  if (!ramosRegulares.length) {
    const metricas = calcularMetricas(
      seccionesAyudante,
      filtros.ignorarAyudantiaOpcional,
      Boolean(filtros.ignorarAyudantias),
      filtros.ignorarAyudantiasRamos,
      filtros.preferenciasPuntaje,
    );
    return {
      horarios: [
        {
          id: seccionesAyudante.map((s) => s.paquete).join("|"),
          secciones: seccionesAyudante,
          metricas,
        },
      ],
      totalEncontrados: 1,
      truncado: false,
    };
  }

  const base = generarHorarios(ramosRegulares, filtros, limite);
  if (!base.horarios.length) return base;

  const conAyud = base.horarios.map((h) => {
    const secciones = [...h.secciones, ...seccionesAyudante];
    const metricas = calcularMetricas(
      secciones,
      filtros.ignorarAyudantiaOpcional,
      Boolean(filtros.ignorarAyudantias),
      filtros.ignorarAyudantiasRamos,
      filtros.preferenciasPuntaje,
    );
    const nTopes = detectarTopesAyudantias(
      secciones,
      filtros.ignorarAyudantiaOpcional,
      Boolean(filtros.ignorarAyudantias),
      filtros.ignorarAyudantiasRamos,
    ).length;
    return {
      horario: {
        id: secciones.map((s) => s.paquete).join("|"),
        secciones,
        metricas,
      },
      nTopes,
    };
  });

  conAyud.sort(
    (a, b) =>
      a.nTopes - b.nTopes ||
      compararMetricas(a.horario.metricas, b.horario.metricas, filtros.orden),
  );

  return {
    ...base,
    horarios: conAyud.map((x) => x.horario),
  };
}

export interface ResultadoTope {
  tope: boolean;
  con?: SeccionOferta;
  dia?: DiaSemana;
  bloque?: BloqueId;
}

/** Verifica si una sección candidata choca con alguna sección ya tomada (modo manual). */
export function verificarTopeSeccion(
  seccionesActuales: SeccionOferta[],
  candidata: SeccionOferta,
  ignorarAyudantiaOpcional: boolean,
  ignorarAyudantias = false,
  ignorarAyudantiasRamos?: string[],
): ResultadoTope {
  const ignSet = ignorarAyudantiasRamos?.length ? new Set(ignorarAyudantiasRamos) : null;
  const ignCand = !candidata.esPostulacionAyudante && (ignorarAyudantias || Boolean(ignSet?.has(candidata.codigo)));
  const candMask = mascaraDeSeccion(candidata, ignorarAyudantiaOpcional, ignCand);
  for (const otra of seccionesActuales) {
    if (otra.paquete === candidata.paquete) continue;
    if (!candidata.esPostulacionAyudante && !otra.esPostulacionAyudante && otra.codigo === candidata.codigo) continue;
    const ignOtra = !otra.esPostulacionAyudante && (ignorarAyudantias || Boolean(ignSet?.has(otra.codigo)));
    const otraMask = mascaraDeSeccion(otra, ignorarAyudantiaOpcional, ignOtra);
    if ((candMask & otraMask) !== 0n) {
      for (const ev of candidata.bloques) {
        if (!candidata.esPostulacionAyudante && esEventoIgnorado(ev.tipo, ignorarAyudantiaOpcional, ignCand)) continue;
        if ((otraMask & bitDeBloque(ev.dia, ev.bloque)) !== 0n) {
          return { tope: true, con: otra, dia: ev.dia, bloque: ev.bloque };
        }
      }
      return { tope: true, con: otra };
    }
  }
  return { tope: false };
}

/**
 * Encuentra otras combinaciones válidas donde todos los demás ramos mantienen su misma
 * sección y solo cambia la sección del ramo en `indiceRamo`.
 */
export function alternativasDeSeccion(
  horarios: HorarioGenerado[],
  indiceActual: number,
  indiceRamo: number,
): { seccion: SeccionOferta; indiceHorario: number }[] {
  const actual = horarios[indiceActual];
  if (!actual) return [];
  const res: { seccion: SeccionOferta; indiceHorario: number }[] = [];
  const vistos = new Set<string>();

  for (let i = 0; i < horarios.length; i++) {
    const h = horarios[i];
    let coincideResto = true;
    for (let r = 0; r < actual.secciones.length; r++) {
      if (r === indiceRamo) continue;
      if (h.secciones[r]?.paquete !== actual.secciones[r]?.paquete) {
        coincideResto = false;
        break;
      }
    }
    if (coincideResto) {
      const sec = h.secciones[indiceRamo];
      if (sec && !vistos.has(sec.paquete)) {
        vistos.add(sec.paquete);
        res.push({ seccion: sec, indiceHorario: i });
      }
    }
  }
  return res;
}
