// Catálogo y clasificación de electivos profesionales de la Escuela de Informática y
// Telecomunicaciones (EIT) de la UDP: oferta vigente, códigos históricos y articulación MCI.
import { normalizarTexto } from "./format";

export type AreaElectivoEIT = "ELEC-INF" | "ELEC-TEL" | "ELEC";

export interface ElectivoEITDef {
  /** Código normalizado sin espacios ni guiones (ej. "CIT3325"). */
  codigo: string;
  nombre: string;
  area: AreaElectivoEIT;
  origen: "oferta-2026-1" | "historico" | "mci";
}

/** Normaliza un código de asignatura: "cit-3325 " -> "CIT3325". */
const normCodigo = (codigo: string) => codigo.toUpperCase().replace(/[\s-]+/g, "");

/**
 * Códigos CIT3xxx y CIT4xxx obligatorios, prácticas y vías de titulación en las mallas EIT
 * (malla antigua y malla 2026). Nunca deben clasificarse como electivos profesionales.
 */
export const CODIGOS_OBLIGATORIOS_EIT: ReadonlySet<string> = new Set([
  // Malla antigua (inf.json)
  "CIT3000",
  "CIT3100",
  "CIT3202",
  "CIT3203",
  "CIT4000",
  "CIT4001",
  "CIT4002",
  "CIT4011",
  "CIT4012",
  "CIT4013",
  "CIT4014",
  // Malla 2026 (inf-nueva.json)
  "CIT3600",
  "CIT3610",
  "CIT3620",
  "CIT3621",
  "CIT4300",
  "CIT4301",
]);

/**
 * Registro estructurado de electivos EIT conocidos:
 * - Todos los electivos de public/oferta/eit.json (2026-1)
 * - Electivos históricos recientes (CIT33xx / CIT34xx) y cursos de articulación MCI
 */
export const ELECTIVOS_EIT: readonly ElectivoEITDef[] = [
  // Oferta 2026-1 — Informática (FI / ELEC-INF)
  { codigo: "CIT3325", nombre: "Inteligencia de Negocios", area: "ELEC-INF", origen: "oferta-2026-1" },
  { codigo: "CIT3349", nombre: "Grafos y Algoritmos", area: "ELEC-INF", origen: "oferta-2026-1" },
  { codigo: "CIT3352", nombre: "Algoritmos Exactos y Metaheurísticas", area: "ELEC-INF", origen: "oferta-2026-1" },
  { codigo: "CIT3358", nombre: "Blockchain y Algoritmos Descentralizados", area: "ELEC-INF", origen: "oferta-2026-1" },
  { codigo: "CIT3363", nombre: "Sistemas de Información Empresariales", area: "ELEC-INF", origen: "oferta-2026-1" },
  { codigo: "CIT3366", nombre: "Data Driven Banking", area: "ELEC-INF", origen: "oferta-2026-1" },

  // Oferta 2026-1 — Telecomunicaciones (TIC / ELEC-TEL)
  { codigo: "CIT3415", nombre: "Seguridad y Pentesting de Aplicaciones", area: "ELEC-TEL", origen: "oferta-2026-1" },
  { codigo: "CIT3420", nombre: "Redes Ópticas de Datos", area: "ELEC-TEL", origen: "oferta-2026-1" },
  { codigo: "CIT3423", nombre: "Televisión Digital", area: "ELEC-TEL", origen: "oferta-2026-1" },
  { codigo: "CIT3427", nombre: "Internet de las Cosas", area: "ELEC-TEL", origen: "oferta-2026-1" },
  { codigo: "CIT3432", nombre: "Comunicaciones Satelitales", area: "ELEC-TEL", origen: "oferta-2026-1" },
  { codigo: "CIT3433", nombre: "Interoperabilidad y Sistemas de Telecomunicaciones", area: "ELEC-TEL", origen: "oferta-2026-1" },

  // Electivos históricos EIT — Informática (FI / ELEC-INF)
  { codigo: "CIT3310", nombre: "Minería de Datos", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3311", nombre: "Aprendizaje Automático", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3312", nombre: "Procesamiento de Lenguaje Natural", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3313", nombre: "Visión por Computador", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3314", nombre: "Aprendizaje Profundo", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3318", nombre: "Computación en la Nube", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3320", nombre: "Desarrollo de Videojuegos", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3322", nombre: "Ingeniería de Datos", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3330", nombre: "Sistemas Recomendadores", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3335", nombre: "DevOps y Entrega Continua", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3340", nombre: "Tópicos Avanzados en Informática", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3345", nombre: "Ciberseguridad Ofensiva y Defensiva", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3350", nombre: "Tópicos en Ingeniería de Software", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3355", nombre: "Inteligencia Artificial Generativa", area: "ELEC-INF", origen: "historico" },
  { codigo: "CIT3360", nombre: "Gestión de Productos Digitales", area: "ELEC-INF", origen: "historico" },

  // Electivos históricos EIT — Telecomunicaciones (TIC / ELEC-TEL)
  { codigo: "CIT3410", nombre: "Redes Definidas por Software", area: "ELEC-TEL", origen: "historico" },
  { codigo: "CIT3411", nombre: "Comunicaciones Móviles 5G", area: "ELEC-TEL", origen: "historico" },
  { codigo: "CIT3412", nombre: "Procesamiento Digital de Señales", area: "ELEC-TEL", origen: "historico" },
  { codigo: "CIT3414", nombre: "Redes de Sensores Inalámbricos", area: "ELEC-TEL", origen: "historico" },
  { codigo: "CIT3416", nombre: "Seguridad en Infraestructura y Redes", area: "ELEC-TEL", origen: "historico" },
  { codigo: "CIT3418", nombre: "Radiofrecuencia y Antenas", area: "ELEC-TEL", origen: "historico" },
  { codigo: "CIT3422", nombre: "Redes de Próxima Generación", area: "ELEC-TEL", origen: "historico" },
  { codigo: "CIT3425", nombre: "Sistemas Embebidos y Microcontroladores", area: "ELEC-TEL", origen: "historico" },
  { codigo: "CIT3428", nombre: "Calidad de Servicio en Redes", area: "ELEC-TEL", origen: "historico" },
  { codigo: "CIT3430", nombre: "Tópicos Avanzados en Telecomunicaciones", area: "ELEC-TEL", origen: "historico" },
  { codigo: "CIT3435", nombre: "Ciberseguridad en Redes y Telecomunicaciones", area: "ELEC-TEL", origen: "historico" },
];

export const ELECTIVOS_EIT_POR_CODIGO: ReadonlyMap<string, ElectivoEITDef> = new Map(
  ELECTIVOS_EIT.map((e) => [normCodigo(e.codigo), e]),
);

export function buscarElectivoEIT(codigo: string): ElectivoEITDef | undefined {
  return ELECTIVOS_EIT_POR_CODIGO.get(normCodigo(codigo));
}

const REGEX_PLACEHOLDER_INF = /^(?:CITOPTINF\d|CIT3[37]X[XYZ]|ELINF\d)$/;
const REGEX_PLACEHOLDER_TEL = /^(?:CITOPTTEL\d|CIT3[48]X[XYZ]|ELTEL\d)$/;
const REGEX_PREFIX_INF = /^CIT3[37]\d{2}$/;
const REGEX_PREFIX_TEL = /^CIT3[48]\d{2}$/;
const REGEX_CIT_AVANZADO = /^CIT[34]\d{3}$/;
const REGEX_MCI = /^MCI\d{3,4}$/;
const REGEX_PRACTICA_TITULACION_COD = /^CIT4(?:0[01]\d|30\d)$/;
const REGEX_PRACTICA_TITULACION_TXT = /\b(practica|pasantia|titulacion|examen de titulo|memoria de titulo|taller profesional|tesis)\b/;
const REGEX_TIPO_ELECTIVO = /\b(electiv\w*|optativ\w*|profundizacion)\b/;

const PATRONES_TEL: readonly RegExp[] = [
  /\btelecom\w*\b/,
  /\belectiv\w*\s+tic\b/,
  /\b(?:area|linea|mencion)\s+tic\b/,
  /\bredes?\s+(?:opticas?|moviles?|inalambricas?|de\s+datos|de\s+sensores|definidas|de\s+proxima)\b/,
  /\bfibra\s+optica\b/,
  /\b(?:satelital\w*|satelite\w*)\b/,
  /\binalambric\w*\b/,
  /\b(?:5g|4g|lte|qos|sdn|rf|fpga)\b/,
  /\b(?:antenas?|radiofrecuencia|espectro|microondas?)\b/,
  /\b(?:senales?|procesamiento\s+digital\s+de\s+senales?)\b/,
  /\btelevision\s+digital\b/,
  /\binternet\s+de\s+las\s+cosas\b/,
  /\biot\b/,
  /\bpentesting\b/,
  /\binteroperabilidad\b/,
  /\b(?:conmutacion|enrutamiento|telefonia)\b/,
  /\b(?:embebid\w*|microcontrolador\w*)\b/,
  /\bcomunicaciones?\b/,
];

const PATRONES_INF: readonly RegExp[] = [
  /\binformatic\w*\b/,
  /\belectiv\w*\s+fi\b/,
  /\b(?:area|linea|mencion)\s+fi\b/,
  /\bcomputacion\b/,
  /\b(?:algoritm\w*|grafos?|metaheuristic\w*)\b/,
  /\bblockchain\b/,
  /\b(?:inteligencia\s+de\s+negocios|business\s+intelligence)\b/,
  /\b(?:data\s+driven|data\s+science|ciencia\s+de\s+datos|mineria\s+de\s+datos|ingenieria\s+de\s+datos|big\s+data)\b/,
  /\b(?:machine\s+learning|aprendizaje\s+automatico|aprendizaje\s+profundo|deep\s+learning)\b/,
  /\b(?:procesamiento\s+de\s+lenguaje|nlp|vision\s+por\s+computador)\b/,
  /\b(?:inteligencia\s+artificial|ia\s+generativa)\b/,
  /\b(?:computacion\s+en\s+la\s+nube|cloud|devops|microservicios)\b/,
  /\b(?:software|videojuegos?|compilador\w*)\b/,
  /\b(?:bases?\s+de\s+datos|sistemas?\s+de\s+informacion|sistemas?\s+recomendadores)\b/,
  /\b(?:desarrollo\s+web|desarrollo\s+movil)\b/,
];

/**
 * Infiera el área de un electivo (Informática vs Telecomunicaciones) a partir de su tipo o nombre.
 * Retorna null si el texto no entrega señal suficiente o resulta ambiguo.
 */
export function inferirAreaElectivo(texto: string): "ELEC-INF" | "ELEC-TEL" | null {
  const t = normalizarTexto(texto).trim();
  if (!t) return null;

  let puntosInf = 0;
  let puntosTel = 0;
  for (const re of PATRONES_INF) if (re.test(t)) puntosInf++;
  for (const re of PATRONES_TEL) if (re.test(t)) puntosTel++;

  if (puntosInf > 0 && puntosTel === 0) return "ELEC-INF";
  if (puntosTel > 0 && puntosInf === 0) return "ELEC-TEL";
  if (puntosInf > puntosTel) return "ELEC-INF";
  if (puntosTel > puntosInf) return "ELEC-TEL";
  return null;
}

export interface OpcionesClasificacionElectivo {
  tipo?: string;
  nombre?: string;
  /** Códigos normalizados obligatorios de la malla activa (mapa.porCodigo). */
  codigosMalla?: ReadonlySet<string>;
}

/**
 * Clasifica un código/ramo como electivo profesional EIT ("ELEC-INF", "ELEC-TEL" o "ELEC"),
 * o retorna null si corresponde a un ramo obligatorio, práctica, titulación o asignatura externa.
 */
export function clasificarElectivoEIT(codigo: string, opts: OpcionesClasificacionElectivo = {}): AreaElectivoEIT | null {
  const c = normCodigo(codigo);
  if (!c) return null;

  const tipoNorm = normalizarTexto(opts.tipo ?? "");
  const nombreNorm = normalizarTexto(opts.nombre ?? "");

  // 1. Placeholders explícitos de electivos en malla / PDF
  if (REGEX_PLACEHOLDER_INF.test(c)) return "ELEC-INF";
  if (REGEX_PLACEHOLDER_TEL.test(c)) return "ELEC-TEL";

  // 2. Excluir explícitamente ramos obligatorios, prácticas, pasantías y vías de titulación
  if (opts.codigosMalla?.has(c)) return null;
  if (CODIGOS_OBLIGATORIOS_EIT.has(c)) return null;
  if (REGEX_PRACTICA_TITULACION_COD.test(c)) return null;
  if (/formacion\s*general/.test(tipoNorm)) return null;
  if (REGEX_PRACTICA_TITULACION_TXT.test(nombreNorm)) return null;

  // 3. Registro estructurado de electivos conocidos (oferta actual + históricos)
  const registrado = ELECTIVOS_EIT_POR_CODIGO.get(c);
  if (registrado) return registrado.area;

  // 4. Prefijos estándar de electivos EIT (malla antigua 33xx/34xx y malla 2026 37xx/38xx)
  if (REGEX_PREFIX_INF.test(c)) return "ELEC-INF";
  if (REGEX_PREFIX_TEL.test(c)) return "ELEC-TEL";

  // 5. Fallback para códigos históricos/variables CIT3xxx, CIT4xxx (no práctica/titulación),
  //    cursos de articulación MCIxxxx, o filas marcadas como Electivo/Optativo/Profundización.
  const esCodigoElectivoHistorico = REGEX_CIT_AVANZADO.test(c) || REGEX_MCI.test(c);
  const esTipoElectivo = REGEX_TIPO_ELECTIVO.test(tipoNorm);

  if (esCodigoElectivoHistorico || esTipoElectivo) {
    return inferirAreaElectivo(tipoNorm) ?? inferirAreaElectivo(nombreNorm) ?? "ELEC";
  }

  return null;
}
