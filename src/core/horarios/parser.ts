// Parser nativo (sin dependencias) para la carga académica UDP en Excel XML (SpreadsheetML) o .xlsx.
import { normalizarTexto } from "../format";
import { claveCodigo, ErrorImportacion, tituloCaso } from "../../importar/udp";
import {
  BLOQUES_UDP,
  type BloqueEvento,
  type BloqueId,
  type DiaSemana,
  type OfertaAcademica,
  type RamoOferta,
  type SeccionOferta,
  type TipoEvento,
} from "./types";

const DIAS_VALIDOS = new Set<DiaSemana>(["LU", "MA", "MI", "JU", "VI", "SA"]);

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const desescapar = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    if (e[0] !== "#") return ENTIDADES[e.toLowerCase()];
    const cp = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
  });

function aMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

const RANGOS_BLOQUES = BLOQUES_UDP.map((b) => ({
  id: b.id,
  inicio: aMinutos(b.inicio),
  fin: aMinutos(b.fin),
}));

/** Convierte un rango horario (ej. "10:00 - 12:50") a los bloques UDP que cubre (["B", "C"]). */
export function bloquesEnRango(inicioStr: string, finStr: string): BloqueId[] {
  const ini = aMinutos(inicioStr);
  const fin = aMinutos(finStr);
  if (!Number.isFinite(ini) || !Number.isFinite(fin) || fin <= ini) return [];
  // Un bloque pertenece al rango si se solapa al menos 30 minutos con [ini, fin].
  return RANGOS_BLOQUES.filter((b) => Math.min(fin, b.fin) - Math.max(ini, b.inicio) >= 30).map((b) => b.id);
}

/**
 * Parsea la celda "Horario" de la UDP. Soporta:
 * - "MA VI 13:00 - 14:20"
 * - "MI 11:30 - 12:50; MI 13:00 - 14:20"
 * - "JU 08:30 - 11:20" (bloque doble continuo)
 * - "" (sin horario fijo)
 */
export function parsearHorarioTexto(texto: string): { dia: DiaSemana; bloque: BloqueId }[] {
  const limpio = texto.trim().toUpperCase();
  if (!limpio) return [];
  const res: { dia: DiaSemana; bloque: BloqueId }[] = [];
  const vistos = new Set<string>();

  for (const parte of limpio.split(";")) {
    const seg = parte.trim();
    if (!seg) continue;
    const m = /(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/.exec(seg);
    if (!m) continue;
    const diasTexto = seg.slice(0, m.index).trim();
    const dias = diasTexto
      .split(/\s+/)
      .filter((d): d is DiaSemana => DIAS_VALIDOS.has(d as DiaSemana));
    const bloques = bloquesEnRango(m[1], m[2]);
    for (const dia of dias) {
      for (const bloque of bloques) {
        const k = `${dia}-${bloque}`;
        if (!vistos.has(k)) {
          vistos.add(k);
          res.push({ dia, bloque });
        }
      }
    }
  }
  return res;
}

export function tipoDeEvento(descripcion: string): TipoEvento {
  const t = normalizarTexto(descripcion);
  if (/ayudantia/.test(t)) return /opcional/.test(t) ? "ayudantia_opcional" : "ayudantia";
  if (/laboratorio|\blab\b/.test(t)) return "laboratorio";
  if (/catedra|ingles|b-learning/.test(t)) return "catedra";
  return "otro";
}

function normalizarNombreProfesor(raw: string): string {
  const limpio = raw.trim().replace(/\s+/g, " ");
  if (!limpio) return "";
  return tituloCaso(limpio);
}

/** Extrae matriz de celdas desde un Excel 2003 XML (SpreadsheetML). */
export function filasDesdeSpreadsheetML(xml: string): string[][] {
  const filas: string[][] = [];
  for (const rowMatch of xml.matchAll(/<Row\b[^>]*>([\s\S]*?)<\/Row>/gi)) {
    const fila: string[] = [];
    let col = 0;
    for (const cellMatch of rowMatch[1].matchAll(/<Cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Cell>)/gi)) {
      const attrs = cellMatch[1] ?? "";
      const idxAttr = /\bss:Index="(\d+)"/i.exec(attrs);
      if (idxAttr) col = Math.max(0, Number(idxAttr[1]) - 1);
      const cuerpo = cellMatch[2] ?? "";
      const dataMatch = /<Data\b[^>]*>([\s\S]*?)<\/Data>/i.exec(cuerpo);
      fila[col] = dataMatch ? desescapar(dataMatch[1]).trim() : "";
      col++;
    }
    if (fila.some((c) => c.length > 0)) filas.push(Array.from(fila, (c) => c ?? ""));
  }
  return filas;
}

type ColRol =
  | "codigo"
  | "nombre"
  | "creditos"
  | "sede"
  | "seccion"
  | "evento"
  | "horario"
  | "profesor"
  | "categoria"
  | "paquete"
  | "vacantes";

function detectarRol(h: string): ColRol | null {
  const n = normalizarTexto(h).replace(/[^a-z0-9]/g, "");
  if (!n) return null;
  if (n === "asignatura" || n === "codigo" || n === "sigla") return "codigo";
  if (n.includes("nombreasig") || n === "nombre") return "nombre";
  if (n.includes("credito")) return "creditos";
  if (n === "sede") return "sede";
  if (n === "seccion") return "seccion";
  if (n.includes("evento") || n.includes("descrip")) return "evento";
  if (n === "horario") return "horario";
  if (n.includes("profesor") || n.includes("docente")) return "profesor";
  if (n.includes("catpaquete") || n.includes("categoria")) return "categoria";
  if (n === "paquete") return "paquete";
  if (n.includes("vac")) return "vacantes";
  return null;
}

/** Construye OfertaAcademica desde una matriz de filas (encabezados + datos). */
export function ofertaDesdeFilas(
  filas: string[][],
  meta: { periodo?: string; fuente?: string } = {},
): OfertaAcademica {
  let headerIdx = -1;
  let cols = new Map<ColRol, number>();

  for (let i = 0; i < Math.min(filas.length, 15); i++) {
    const mapa = new Map<ColRol, number>();
    filas[i].forEach((c, j) => {
      const r = detectarRol(c);
      if (r && !mapa.has(r)) mapa.set(r, j);
    });
    if (mapa.has("codigo") && mapa.has("horario") && mapa.has("seccion")) {
      headerIdx = i;
      cols = mapa;
      break;
    }
  }
  if (headerIdx < 0) {
    throw new ErrorImportacion(
      "No encontré los encabezados de carga académica (Asignatura, Sección, Horario). ¿Es el Excel de oferta de la UDP?",
    );
  }

  const get = (f: string[], r: ColRol) => {
    const idx = cols.get(r);
    return idx !== undefined ? (f[idx] ?? "").trim() : "";
  };

  interface AcumSeccion {
    paquete: string;
    codigo: string;
    nombre: string;
    creditos: number;
    sede: string;
    seccion: string;
    categoria: string;
    vacantes: number;
    profesoresCatedra: Set<string>;
    profesoresTodos: Set<string>;
    bloquesMap: Map<string, BloqueEvento>;
    bLearning: boolean;
  }

  const porPaquete = new Map<string, AcumSeccion>();

  for (let i = headerIdx + 1; i < filas.length; i++) {
    const f = filas[i];
    const codigoRaw = get(f, "codigo");
    if (!codigoRaw) continue;
    const codigo = claveCodigo(codigoRaw);
    const seccion = get(f, "seccion") || "Sección 1";
    const categoria = get(f, "categoria") || "Vacantes de Carrera";
    const paquete = get(f, "paquete") || `${codigo}_${seccion}_${categoria}`;
    const nombreRaw = get(f, "nombre");
    const creditos = Math.max(0, parseInt(get(f, "creditos"), 10) || 0);
    const sede = get(f, "sede") || "S-SANTIAGO";
    const evento = get(f, "evento") || "CÁTEDRA";
    const horario = get(f, "horario");
    const prof = normalizarNombreProfesor(get(f, "profesor"));
    const vac = Math.max(0, parseInt(get(f, "vacantes"), 10) || 0);
    const tipo = tipoDeEvento(evento);
    const bLearning = /b-?learn/i.test(evento) || /_CB\d+/i.test(paquete);

    let acum = porPaquete.get(paquete);
    if (!acum) {
      acum = {
        paquete,
        codigo,
        nombre: nombreRaw ? tituloCaso(nombreRaw) : codigo,
        creditos,
        sede,
        seccion,
        categoria,
        vacantes: vac,
        profesoresCatedra: new Set(),
        profesoresTodos: new Set(),
        bloquesMap: new Map(),
        bLearning,
      };
      porPaquete.set(paquete, acum);
    } else {
      if (vac > acum.vacantes) acum.vacantes = vac;
      if (bLearning) acum.bLearning = true;
    }

    if (prof) {
      acum.profesoresTodos.add(prof);
      if (tipo === "catedra") acum.profesoresCatedra.add(prof);
    }

    for (const { dia, bloque } of parsearHorarioTexto(horario)) {
      const k = `${dia}-${bloque}-${tipo}`;
      const existente = acum.bloquesMap.get(k);
      if (!existente) {
        acum.bloquesMap.set(k, {
          dia,
          bloque,
          tipo,
          descripcion: tituloCaso(evento),
          profesor: prof || undefined,
        });
      } else if (prof && existente.profesor && !existente.profesor.includes(prof)) {
        existente.profesor = `${existente.profesor} / ${prof}`;
      } else if (prof && !existente.profesor) {
        existente.profesor = prof;
      }
    }
  }

  const porRamo = new Map<string, RamoOferta>();
  for (const acum of porPaquete.values()) {
    const profs = acum.profesoresCatedra.size ? [...acum.profesoresCatedra] : [...acum.profesoresTodos];
    const sec: SeccionOferta = {
      paquete: acum.paquete,
      codigo: acum.codigo,
      nombre: acum.nombre,
      creditos: acum.creditos,
      sede: acum.sede,
      seccion: acum.seccion,
      categoria: acum.categoria,
      vacantes: acum.vacantes,
      profesor: profs.join(" / "),
      bloques: [...acum.bloquesMap.values()],
      ...(acum.bLearning ? { bLearning: true } : {}),
    };
    let ramo = porRamo.get(acum.codigo);
    if (!ramo) {
      ramo = { codigo: acum.codigo, nombre: acum.nombre, creditos: acum.creditos, secciones: [] };
      porRamo.set(acum.codigo, ramo);
    }
    ramo.secciones.push(sec);
  }

  const ordenSeccion = (s: SeccionOferta) => {
    const n = /\d+/.exec(s.seccion);
    return n ? Number(n[0]) : 999;
  };
  const ramos = [...porRamo.values()]
    .map((r) => ({
      ...r,
      secciones: r.secciones.sort((a, b) => ordenSeccion(a) - ordenSeccion(b) || a.paquete.localeCompare(b.paquete)),
    }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

  if (!ramos.length) {
    throw new ErrorImportacion("El archivo no contiene asignaturas de carga académica.");
  }

  return {
    periodo: meta.periodo ?? "Personalizada",
    actualizada: new Date().toISOString().slice(0, 10),
    fuente: meta.fuente ?? "Excel carga académica UDP",
    ramos,
  };
}

export function parsearOfertaXML(xml: string, meta?: { periodo?: string; fuente?: string }): OfertaAcademica {
  const filas = filasDesdeSpreadsheetML(xml);
  return ofertaDesdeFilas(filas, meta);
}

/**
 * Lee un archivo de carga académica subido por el usuario:
 * soporta SpreadsheetML XML (.xls de la UDP / .xml) y .xlsx estándar.
 */
export async function leerArchivoOferta(file: File): Promise<OfertaAcademica> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  // Si empieza por PK (0x50 0x4B), es un ZIP (.xlsx)
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const filas = await filasDesdeXLSX(buffer);
    return ofertaDesdeFilas(filas, { periodo: "Cargada desde Excel", fuente: file.name });
  }
  const texto = new TextDecoder("utf-8").decode(bytes);
  if (texto.includes("<Workbook") || texto.includes("<Row")) {
    return parsearOfertaXML(texto, { periodo: "Cargada desde Excel", fuente: file.name });
  }
  throw new ErrorImportacion("Formato no reconocido. Sube el Excel de carga académica (.xls XML o .xlsx) de la UDP.");
}

// ── Lector mínimo de .xlsx (mismo patrón sin dependencias que importar/trabajo.ts) ──

async function inflarRaw(datos: Uint8Array): Promise<Uint8Array> {
  const lector = new Blob([new Uint8Array(datos)]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    trozos.push(value);
  }
  const out = new Uint8Array(total);
  let pos = 0;
  trozos.forEach((t) => (out.set(t, pos), (pos += t.length)));
  return out;
}

async function filasDesdeXLSX(buffer: ArrayBuffer): Promise<string[][]> {
  const bytes = new Uint8Array(buffer);
  const vista = new DataView(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (vista.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ErrorImportacion("El archivo .xlsx no es válido.");
  const total = vista.getUint16(eocd + 10, true);
  let pos = vista.getUint32(eocd + 16, true);
  const utf8 = new TextDecoder();
  const entradas = new Map<string, { metodo: number; comp: number; offset: number }>();
  for (let n = 0; n < total; n++) {
    const ln = vista.getUint16(pos + 28, true);
    const nombre = utf8.decode(bytes.subarray(pos + 46, pos + 46 + ln));
    entradas.set(nombre, {
      metodo: vista.getUint16(pos + 10, true),
      comp: vista.getUint32(pos + 20, true),
      offset: vista.getUint32(pos + 42, true),
    });
    pos += 46 + ln + vista.getUint16(pos + 30, true) + vista.getUint16(pos + 32, true);
  }
  const leer = async (nombre: string): Promise<string> => {
    const e = entradas.get(nombre);
    if (!e) return "";
    const ini = e.offset + 30 + vista.getUint16(e.offset + 26, true) + vista.getUint16(e.offset + 28, true);
    const crudo = bytes.subarray(ini, ini + e.comp);
    if (e.metodo === 0) return utf8.decode(crudo);
    return utf8.decode(await inflarRaw(crudo));
  };
  const ssXml = await leer("xl/sharedStrings.xml");
  const compartidos = [...ssXml.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) =>
    [...(m[1] ?? "").matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((t) => desescapar(t[1] ?? "")).join(""),
  );
  const hojas = [...entradas.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();
  if (!hojas.length) throw new ErrorImportacion("El archivo .xlsx no tiene hojas.");
  const sheetXml = await leer(hojas[0]);
  const colNum = (letras: string) => [...letras].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const filas: string[][] = [];
  for (const row of sheetXml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const celdas: string[] = [];
    for (const c of (row[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+)\d+"/.exec(c[1]);
      if (!ref) continue;
      const tipo = /\bt="([^"]+)"/.exec(c[1])?.[1];
      const cuerpo = c[2] ?? "";
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
      let val = "";
      if (tipo === "inlineStr") {
        val = [...cuerpo.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((t) => desescapar(t[1] ?? "")).join("");
      } else if (v !== undefined) {
        val = tipo === "s" ? (compartidos[Number(v)] ?? "") : desescapar(v);
      }
      celdas[colNum(ref[1])] = val;
    }
    if (celdas.some((x) => x && x.trim().length > 0)) filas.push(Array.from(celdas, (x) => x ?? ""));
  }
  return filas;
}
