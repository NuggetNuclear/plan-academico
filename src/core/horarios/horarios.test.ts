import { describe, expect, it } from "vitest";
import mallaJSON from "../../../public/carreras/inf.json";
import ofertaJSON from "../../../public/oferta/eit.json";
import { construirCurriculum, evaluarReglaTitulacion } from "../curriculum";
import { estadoInicial } from "../state";
import type { MallaDef } from "../types";
import { generarHorarioICS, textoPaquetesParaCopiar } from "./exportar";
import { analizarRamoEnMalla, codigosRecomendadosDelPlan } from "./malla";
import {
  alternativasDeSeccion,
  filtrosPorDefecto,
  generarHorarios,
  verificarTopeSeccion,
} from "./motor";
import { bloquesEnRango, parsearHorarioTexto, parsearOfertaXML } from "./parser";
import type { OfertaAcademica } from "./types";

const oferta = ofertaJSON as OfertaAcademica;
const cur = construirCurriculum(mallaJSON as MallaDef);

describe("parser de horarios UDP", () => {
  it("convierte rangos simples, bloques dobles, sábados y múltiples segmentos", () => {
    expect(bloquesEnRango("10:00", "12:50")).toEqual(["B", "C"]);
    expect(bloquesEnRango("08:30", "11:20")).toEqual(["A", "B"]);
    expect(parsearHorarioTexto("MA VI 13:00 - 14:20")).toEqual([
      { dia: "MA", bloque: "D" },
      { dia: "VI", bloque: "D" },
    ]);
    expect(parsearHorarioTexto("MI 11:30 - 12:50; SA 08:30 - 11:20")).toEqual([
      { dia: "MI", bloque: "C" },
      { dia: "SA", bloque: "A" },
      { dia: "SA", bloque: "B" },
    ]);
    expect(parsearHorarioTexto("")).toEqual([]);
  });

  it("parsea XML SpreadsheetML agrupando eventos por paquete", () => {
    const xml = `<?xml version="1.0"?><Workbook><Worksheet><Table>
      <Row><Cell><Data>Asignatura</Data></Cell><Cell><Data>Nombre Asig.</Data></Cell><Cell><Data>Créditos</Data></Cell><Cell><Data>Sede</Data></Cell><Cell><Data>Sección</Data></Cell><Cell><Data>Descrip. Evento</Data></Cell><Cell><Data>Horario</Data></Cell><Cell><Data>Profesor</Data></Cell><Cell><Data>Cat. Paquete</Data></Cell><Cell><Data>Paquete</Data></Cell><Cell><Data>Vac.</Data></Cell></Row>
      <Row><Cell><Data>CIT2007</Data></Cell><Cell><Data>BASES DE DATOS</Data></Cell><Cell><Data>6</Data></Cell><Cell><Data>S-SANTIAGO</Data></Cell><Cell><Data>Sección 1</Data></Cell><Cell><Data>CÁTEDRA 01</Data></Cell><Cell><Data>LU JU 10:00 - 11:20</Data></Cell><Cell><Data>PEREZ JUAN</Data></Cell><Cell><Data>Vacantes de Carrera</Data></Cell><Cell><Data>CIT2007_VC01</Data></Cell><Cell><Data>35</Data></Cell></Row>
      <Row><Cell><Data>CIT2007</Data></Cell><Cell><Data>BASES DE DATOS</Data></Cell><Cell><Data>6</Data></Cell><Cell><Data>S-SANTIAGO</Data></Cell><Cell><Data>Sección 1</Data></Cell><Cell><Data>LABORATORIO 01</Data></Cell><Cell><Data>MI 14:30 - 15:50</Data></Cell><Cell><Data>PEREZ JUAN</Data></Cell><Cell><Data>Vacantes de Carrera</Data></Cell><Cell><Data>CIT2007_VC01</Data></Cell><Cell><Data>35</Data></Cell></Row>
    </Table></Worksheet></Workbook>`;
    const parsed = parsearOfertaXML(xml, { periodo: "2026-1" });
    expect(parsed.ramos).toHaveLength(1);
    expect(parsed.ramos[0].secciones).toHaveLength(1);
    expect(parsed.ramos[0].secciones[0].bloques).toHaveLength(3);
    expect(parsed.ramos[0].secciones[0].bloques[2].tipo).toBe("laboratorio");
  });

  it("oferta precargada 2026-1 contiene los 63 ramos y casos borde reales", () => {
    expect(oferta.periodo).toBe("2026-1");
    expect(oferta.ramos).toHaveLength(63);

    const cbf = oferta.ramos.find((r) => r.codigo === "CBF1002")!;
    expect(cbf.secciones[0].bloques.some((b) => b.tipo === "laboratorio")).toBe(true);
    expect(cbf.secciones[0].bloques.some((b) => b.tipo === "ayudantia")).toBe(true);

    const cii2002 = oferta.ramos.find((r) => r.codigo === "CII2002")!;
    expect(cii2002.secciones[0].bloques.some((b) => b.tipo === "ayudantia_opcional")).toBe(true);

    const pri = oferta.ramos.find((r) => r.codigo === "PRI0001")!;
    expect(pri.secciones[0].bloques).toHaveLength(0);

    const cig = oferta.ramos.find((r) => r.codigo === "CIG1002")!;
    expect(cig.secciones.some((s) => s.sede === "S-HUECHURABA")).toBe(true);
  });
});

describe("motor de generación sin topes", () => {
  const buscar = (cods: string[]) => cods.map((c) => oferta.ramos.find((r) => r.codigo === c)!);

  it("genera combinaciones estrictamente sin topes para 5 ramos reales 2026-1", () => {
    const ramos = buscar(["CBM1105", "CBM1106", "CBF1002", "CIT2306", "CIT2107"]);
    const res = generarHorarios(ramos, filtrosPorDefecto(), 100);
    expect(res.horarios.length).toBeGreaterThan(0);

    for (const h of res.horarios) {
      expect(h.secciones).toHaveLength(5);
      const vistos = new Set<string>();
      for (const sec of h.secciones) {
        for (const ev of sec.bloques) {
          const k = `${ev.dia}-${ev.bloque}`;
          expect(vistos.has(k)).toBe(false);
          vistos.add(k);
        }
      }
    }
  });

  it("respeta bloques bloqueados y fijación de secciones", () => {
    const ramos = buscar(["CBM1105", "CIT2306"]);
    const fija = ramos[1].secciones[0].paquete;
    const filtros = {
      ...filtrosPorDefecto(),
      bloquesBloqueados: ["LU-A", "MA-A", "MI-A", "JU-A", "VI-A"],
      seccionesFijas: { CIT2306: fija },
    };
    const res = generarHorarios(ramos, filtros, 50);
    expect(res.horarios.length).toBeGreaterThan(0);
    for (const h of res.horarios) {
      expect(h.secciones[1].paquete).toBe(fija);
      for (const sec of h.secciones) {
        expect(sec.bloques.some((b) => b.bloque === "A")).toBe(false);
      }
    }
  });

  it("detecta topes en modo manual y encuentra alternativas compatibles", () => {
    const ramos = buscar(["CBM1105", "CBM1106"]);
    const res = generarHorarios(ramos, filtrosPorDefecto(), 50);
    expect(res.horarios.length).toBeGreaterThan(1);
    const alts = alternativasDeSeccion(res.horarios, 0, 0);
    expect(alts.length).toBeGreaterThanOrEqual(1);

    const sec0 = res.horarios[0].secciones[0];
    const otraMismoBloque = {
      ...sec0,
      codigo: "OTRO100",
      paquete: "OTRO100_VC01",
    };
    const tope = verificarTopeSeccion([sec0], otraMismoBloque, false);
    expect(tope.tope).toBe(true);
    expect(tope.con?.codigo).toBe(sec0.codigo);
  });

  it("exporta texto de paquetes y calendario .ics válidos", () => {
    const ramos = buscar(["CIT2306", "CIT2107"]);
    const res = generarHorarios(ramos, filtrosPorDefecto(), 1);
    const secs = res.horarios[0].secciones;
    const txt = textoPaquetesParaCopiar(secs, "2026-1");
    expect(txt).toContain(secs[0].paquete);
    expect(txt).toContain("2026-1");

    const ics = generarHorarioICS(secs, "2026-1");
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;COUNT=16");
    expect(ics).toContain("END:VCALENDAR");
  });
});

describe("equivalencias malla antigua y reglamento de titulación EIT", () => {
  it("resuelve equivalencias 2026-1 hacia la malla antigua y detecta prerrequisitos", () => {
    const st = estadoInicial();
    const ctx = { cur, st };
    const cbm1100 = oferta.ramos.find((r) => r.codigo === "CBM1100")!;
    const cbm1102 = oferta.ramos.find((r) => r.codigo === "CBM1102")!;
    const cit2306 = oferta.ramos.find((r) => r.codigo === "CIT2306")!;
    const eii1300 = oferta.ramos.find((r) => r.codigo === "EII1300")!;

    expect(analizarRamoEnMalla(ctx, cbm1100).mallaId).toBe("CBM-1000");
    expect(analizarRamoEnMalla(ctx, cbm1100).estado).toBe("disponible");
    expect(analizarRamoEnMalla(ctx, cbm1102).estado).toBe("bloqueado");
    expect(analizarRamoEnMalla(ctx, cit2306).mallaId).toBe("CIT-2006");
    expect(analizarRamoEnMalla(ctx, eii1300).mallaId).toBe("CII-2100");

    // Recomienda ramos del próximo semestre presentes en la oferta
    const rec = codigosRecomendadosDelPlan(ctx, oferta);
    expect(rec.length).toBeGreaterThan(0);
  });

  it("evalúa las 4 vías de titulación (CIT4011–CIT4014) según pendientes hasta S10", () => {
    const hastaS10 = cur.ramos.filter((r) => r.semestre >= 1 && r.semestre <= 10).map((r) => r.id);

    // 0 pendientes: todas habilitadas
    const todos = new Set(hastaS10);
    expect(evaluarReglaTitulacion(cur, todos, "CIT4011").ok).toBe(true);
    expect(evaluarReglaTitulacion(cur, todos, "CIT4012").ok).toBe(true);
    expect(evaluarReglaTitulacion(cur, todos, "CIT4013").ok).toBe(true);
    expect(evaluarReglaTitulacion(cur, todos, "CIT4014").ok).toBe(true);

    // 1 pendiente: solo Memoria (CIT4012) y Taller Profesional (CIT4013)
    const menos1 = new Set(hastaS10.slice(1));
    expect(evaluarReglaTitulacion(cur, menos1, "CIT4011").ok).toBe(false);
    expect(evaluarReglaTitulacion(cur, menos1, "CIT4012").ok).toBe(true);
    expect(evaluarReglaTitulacion(cur, menos1, "CIT4013").ok).toBe(true);
    expect(evaluarReglaTitulacion(cur, menos1, "CIT4014").ok).toBe(false);

    // 2 pendientes: solo Taller Profesional (CIT4013)
    const menos2 = new Set(hastaS10.slice(2));
    expect(evaluarReglaTitulacion(cur, menos2, "CIT4012").ok).toBe(false);
    expect(evaluarReglaTitulacion(cur, menos2, "CIT4013").ok).toBe(true);

    // 3 pendientes: ninguna
    const menos3 = new Set(hastaS10.slice(3));
    expect(evaluarReglaTitulacion(cur, menos3, "CIT4013").ok).toBe(false);
  });
});
