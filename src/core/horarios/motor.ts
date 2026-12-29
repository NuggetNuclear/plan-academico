// Motor de generación y validación de horarios sin topes (backtracking + bitmasks O(1)).
import {
  BLOQUES_UDP,
  DIAS_SEMANA,
  type BloqueId,
  type DiaSemana,
  type FiltrosGenerador,
  type HorarioGenerado,
  type MetricasHorario,
  type RamoOferta,
  type SeccionOferta,
} from "./types";

const DIA_IDX: Record<DiaSemana, number> = { LU: 0, MA: 1, MI: 2, JU: 3, VI: 4, SA: 5 };
const BLOQUE_IDX: Record<BloqueId, number> = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5, G: 6, H: 7, I: 8 };
const NUM_BLOQUES = BLOQUES_UDP.length; // 9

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

export function mascaraDeSeccion(sec: SeccionOferta, ignorarAyudantiaOpcional: boolean): bigint {
  let mask = 0n;
  for (const ev of sec.bloques) {
    if (ignorarAyudantiaOpcional && ev.tipo === "ayudantia_opcional") continue;
    mask |= bitDeBloque(ev.dia, ev.bloque);
  }
  return mask;
}

export function filtrosPorDefecto(): FiltrosGenerador {
  return {
    sedes: ["S-SANTIAGO"],
    soloVacantesCarrera: true,
    soloConVacantes: false,
    ignorarAyudantiaOpcional: false,
    bloquesBloqueados: [],
    seccionesFijas: {},
    paquetesExcluidos: [],
    orden: "ventanas",
  };
}

/** Filtra las secciones elegibles de un ramo según sede, categoría, vacantes, bloqueos y fijaciones. */
export function filtrarSeccionesRamo(ramo: RamoOferta, filtros: FiltrosGenerador): SeccionOferta[] {
  const bloqueadosMask = mascaraBloquesBloqueados(filtros.bloquesBloqueados);
  const excluidos = new Set(filtros.paquetesExcluidos);
  const fija = filtros.seccionesFijas[ramo.codigo];
  const sedesSet = filtros.sedes.length ? new Set(filtros.sedes) : null;

  return ramo.secciones.filter((s) => {
    if (fija) return s.paquete === fija;
    if (excluidos.has(s.paquete)) return false;
    if (sedesSet && !sedesSet.has(s.sede)) return false;
    if (filtros.soloVacantesCarrera && !/carrera/i.test(s.categoria)) return false;
    if (filtros.soloConVacantes && s.vacantes <= 0) return false;
    if (bloqueadosMask !== 0n) {
      const m = mascaraDeSeccion(s, filtros.ignorarAyudantiaOpcional);
      if ((m & bloqueadosMask) !== 0n) return false;
    }
    return true;
  });
}

export function calcularMetricas(secciones: SeccionOferta[], ignorarAyudantiaOpcional = false): MetricasHorario {
  const porDia: boolean[][] = DIAS_SEMANA.map(() => Array(NUM_BLOQUES).fill(false));
  let primerBloque = NUM_BLOQUES;
  let ultimoBloque = -1;
  let tieneSabado = false;

  for (const sec of secciones) {
    for (const ev of sec.bloques) {
      if (ignorarAyudantiaOpcional && ev.tipo === "ayudantia_opcional") continue;
      const d = DIA_IDX[ev.dia];
      const b = BLOQUE_IDX[ev.bloque];
      porDia[d][b] = true;
      if (b < primerBloque) primerBloque = b;
      if (b > ultimoBloque) ultimoBloque = b;
      if (ev.dia === "SA") tieneSabado = true;
    }
  }

  let ventanas = 0;
  let diasConClases = 0;
  for (let d = 0; d < porDia.length; d++) {
    const fila = porDia[d];
    const primero = fila.indexOf(true);
    if (primero === -1) continue;
    diasConClases++;
    const ultimo = fila.lastIndexOf(true);
    for (let b = primero + 1; b < ultimo; b++) {
      if (!fila[b]) ventanas++;
    }
  }

  return { ventanas, diasConClases, primerBloque, ultimoBloque, tieneSabado };
}

function compararMetricas(a: MetricasHorario, b: MetricasHorario, criterio: FiltrosGenerador["orden"]): number {
  if (criterio === "ventanas") {
    return a.ventanas - b.ventanas || a.diasConClases - b.diasConClases || a.ultimoBloque - b.ultimoBloque;
  }
  if (criterio === "dias") {
    return a.diasConClases - b.diasConClases || a.ventanas - b.ventanas || a.ultimoBloque - b.ultimoBloque;
  }
  if (criterio === "temprano") {
    return a.ultimoBloque - b.ultimoBloque || a.ventanas - b.ventanas || a.diasConClases - b.diasConClases;
  }
  // "tarde": maximizar primerBloque
  return b.primerBloque - a.primerBloque || a.ventanas - b.ventanas || a.diasConClases - b.diasConClases;
}

export interface ResultadoGeneracion {
  horarios: HorarioGenerado[];
  totalEncontrados: number;
  truncado: boolean;
  /** Si algún ramo quedó sin secciones elegibles antes de buscar combinaciones. */
  ramoSinOpciones?: string;
}

const MAX_NODOS = 120_000;
const MAX_CANDIDATOS = 2_500;

/**
 * Genera combinaciones sin topes mediante backtracking con poda temprana (MRV + bitmasks).
 * Siempre responde rápido (< 20 ms típico) incluso con 7+ ramos.
 */
export function generarHorarios(
  ramosSeleccionados: RamoOferta[],
  filtros: FiltrosGenerador,
  limite = 300,
): ResultadoGeneracion {
  if (!ramosSeleccionados.length) {
    return { horarios: [], totalEncontrados: 0, truncado: false };
  }

  const opcionesPorRamo = ramosSeleccionados.map((ramo, ordenOriginal) => {
    const secs = filtrarSeccionesRamo(ramo, filtros);
    return {
      ramo,
      ordenOriginal,
      opciones: secs.map((sec) => ({
        sec,
        mask: mascaraDeSeccion(sec, filtros.ignorarAyudantiaOpcional),
      })),
    };
  });

  const vacio = opcionesPorRamo.find((o) => o.opciones.length === 0);
  if (vacio) {
    return { horarios: [], totalEncontrados: 0, truncado: false, ramoSinOpciones: vacio.ramo.codigo };
  }

  // MRV: ordenar por menor cantidad de secciones primero para podar ramas inválidas rápido.
  const ordenados = [...opcionesPorRamo].sort((a, b) => a.opciones.length - b.opciones.length);
  const elegidas: SeccionOferta[] = Array(ordenados.length);
  const candidatos: HorarioGenerado[] = [];
  let nodos = 0;
  let truncado = false;

  const backtrack = (idx: number, ocupado: bigint) => {
    if (truncado) return;
    if (idx === ordenados.length) {
      // Restaurar el orden original en que el usuario seleccionó los ramos
      const secciones = Array<SeccionOferta>(ordenados.length);
      for (let i = 0; i < ordenados.length; i++) {
        secciones[ordenados[i].ordenOriginal] = elegidas[i];
      }
      candidatos.push({
        id: secciones.map((s) => s.paquete).join("|"),
        secciones,
        metricas: calcularMetricas(secciones, filtros.ignorarAyudantiaOpcional),
      });
      if (candidatos.length >= MAX_CANDIDATOS) truncado = true;
      return;
    }

    const { opciones } = ordenados[idx];
    for (let i = 0; i < opciones.length; i++) {
      if (++nodos > MAX_NODOS) {
        truncado = true;
        return;
      }
      const { sec, mask } = opciones[i];
      if ((ocupado & mask) !== 0n) continue;
      elegidas[idx] = sec;
      backtrack(idx + 1, ocupado | mask);
    }
  };

  backtrack(0, 0n);

  candidatos.sort((a, b) => compararMetricas(a.metricas, b.metricas, filtros.orden));

  return {
    horarios: candidatos.slice(0, limite),
    totalEncontrados: candidatos.length,
    truncado,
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
): ResultadoTope {
  const candMask = mascaraDeSeccion(candidata, ignorarAyudantiaOpcional);
  for (const otra of seccionesActuales) {
    if (otra.codigo === candidata.codigo) continue;
    const otraMask = mascaraDeSeccion(otra, ignorarAyudantiaOpcional);
    if ((candMask & otraMask) !== 0n) {
      for (const ev of candidata.bloques) {
        if (ignorarAyudantiaOpcional && ev.tipo === "ayudantia_opcional") continue;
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
