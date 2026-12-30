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
  aplicarPresetGod,
  bloquesEfectivosBloqueados,
  calcularMetricas,
  detectarTopesAyudantias,
  filtrosPorDefecto,
  generarHorarios,
  generarHorariosConAyudantias,
  ramoModoAyudante,
  resolverSeccionesAyudante,
  verificarTopeSeccion,
} from "./motor";
import { bloquesEnRango, parsearHorarioTexto, parsearOfertaXML } from "./parser";
import type { OfertaAcademica, SeccionOferta } from "./types";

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

  it("optimizador GOD (branch-and-bound) encuentra 0 ventanas / alto puntaje en 6 ramos reales 2026-1 en < 100 ms", () => {
    // 6 ramos pesados de la oferta real 2026-1 (múltiples secciones con cátedras, labs y ayudantías)
    const ramos = buscar(["CBM1105", "CBM1106", "CBF1002", "CIT2306", "CIT2107", "CIG1002"]);
    const t0 = performance.now();
    const res = generarHorarios(ramos, filtrosPorDefecto(), 100);
    const ms = performance.now() - t0;

    expect(ms).toBeLessThan(100);
    expect(res.horarios.length).toBeGreaterThan(0);

    const mejor = res.horarios[0];
    expect(mejor.metricas.ventanas).toBe(0);
    expect(mejor.metricas.puntajeGod).toBeGreaterThanOrEqual(65);
    expect(mejor.metricas.puntajeGod).toBeLessThanOrEqual(100);

    // Verificar que los resultados vienen estrictamente ordenados de mejor a peor puntajeGod
    for (let i = 1; i < res.horarios.length; i++) {
      expect(res.horarios[i - 1].metricas.puntajeGod).toBeGreaterThanOrEqual(
        res.horarios[i].metricas.puntajeGod,
      );
    }
  });

  it("supera una búsqueda ingenua limitada a las primeras 2500 combinaciones lexicográficas", () => {
    // Construir 6 ramos sintéticos con 6 secciones cada uno (6^6 = 46.656 combinaciones)
    // donde las primeras secciones son malas (muchas ventanas, sábado, bloque A) y la última sección
    // de cada ramo forma un horario perfecto 100/100 (0 ventanas, 3 días LU-MI, viernes libre, sin A/H/I).
    const crearSec = (
      codigo: string,
      idx: number,
      bloques: SeccionOferta["bloques"],
      vacantes = 20,
    ): SeccionOferta => ({
      paquete: `${codigo}_VC0${idx}`,
      codigo,
      nombre: `Ramo ${codigo}`,
      creditos: 5,
      sede: "S-SANTIAGO",
      seccion: `Sección ${idx}`,
      categoria: "Vacantes de Carrera",
      vacantes,
      profesor: "DOCENTE TEST",
      bloques,
    });

    const diasMalos: Array<{ d1: "LU" | "MA" | "MI" | "JU" | "VI" | "SA"; b1: "A" | "H"; d2: "VI" | "SA"; b2: "I" | "G" }> = [
      { d1: "LU", b1: "A", d2: "VI", b2: "I" },
      { d1: "MA", b1: "A", d2: "SA", b2: "G" },
      { d1: "MI", b1: "A", d2: "VI", b2: "G" },
      { d1: "JU", b1: "A", d2: "SA", b2: "I" },
      { d1: "LU", b1: "H", d2: "VI", b2: "I" },
      { d1: "MA", b1: "H", d2: "SA", b2: "G" },
    ];
    const bloquesGod: Array<{ dia: "MA" | "MI" | "JU"; bloque: "B" | "C" | "D" }> = [
      { dia: "MA", bloque: "B" },
      { dia: "MA", bloque: "C" },
      { dia: "MI", bloque: "B" },
      { dia: "MI", bloque: "C" },
      { dia: "JU", bloque: "B" },
      { dia: "JU", bloque: "C" },
    ];

    const ramosSinteticos = Array.from({ length: 6 }, (_, rIdx) => {
      const cod = `TST${rIdx + 1}`;
      const malas = Array.from({ length: 5 }, (__, sIdx) =>
        crearSec(cod, sIdx + 1, [
          { dia: diasMalos[rIdx].d1, bloque: diasMalos[rIdx].b1, tipo: "catedra", descripcion: "CAT" },
          { dia: diasMalos[rIdx].d2, bloque: diasMalos[rIdx].b2, tipo: "catedra", descripcion: "CAT" },
        ]),
      );
      // Última sección: compacta en MA/MI/JU bloques B-C (lunes y viernes libres, 0 ventanas, 3 días, sin extremos)
      const god = crearSec(cod, 6, [
        { dia: bloquesGod[rIdx].dia, bloque: bloquesGod[rIdx].bloque, tipo: "catedra", descripcion: "CAT" },
      ]);
      return {
        codigo: cod,
        nombre: `Test ${rIdx + 1}`,
        creditos: 5,
        secciones: [...malas, god],
      };
    });

    const t0 = performance.now();
    const res = generarHorarios(ramosSinteticos, filtrosPorDefecto(), 20);
    const ms = performance.now() - t0;

    expect(ms).toBeLessThan(100);
    expect(res.horarios.length).toBeGreaterThan(0);
    // El óptimo global (100/100) está al final del espacio lexicográfico; B&B + preordenamiento lo encuentra al instante.
    expect(res.horarios[0].metricas.puntajeGod).toBe(100);
    expect(res.horarios[0].metricas.ventanas).toBe(0);
    expect(res.horarios[0].metricas.diasConClases).toBe(3);
    expect(res.horarios[0].metricas.viernesLibre).toBe(true);
    expect(res.horarios[0].metricas.lunesLibre).toBe(true);
  });

  it("presets GOD (viernesLibre, sinBloqueA, soloManana, menosDias) se componen sin pisar bloqueos manuales", () => {
    const ramos = buscar(["CBM1105", "CBM1106", "CIT2306"]);
    let f = { ...filtrosPorDefecto(), bloquesBloqueados: ["LU-D"] };
    f = aplicarPresetGod(f, "viernesLibre");
    f = aplicarPresetGod(f, "sinBloqueA");

    // El bloqueo manual LU-D se conserva intacto junto a los presets
    const efectivos = bloquesEfectivosBloqueados(f);
    expect(efectivos).toContain("LU-D");
    expect(efectivos).toContain("VI-B");
    expect(efectivos).toContain("MA-A");

    const res = generarHorarios(ramos, f, 50);
    expect(res.horarios.length).toBeGreaterThan(0);
    for (const h of res.horarios) {
      expect(h.metricas.viernesLibre).toBe(true);
      for (const sec of h.secciones) {
        expect(sec.bloques.some((b) => b.dia === "VI")).toBe(false);
        expect(sec.bloques.some((b) => b.bloque === "A")).toBe(false);
        expect(sec.bloques.some((b) => b.dia === "LU" && b.bloque === "D")).toBe(false);
      }
    }

    // Al desactivar viernesLibre, LU-D y sinBloqueA permanecen
    const f2 = aplicarPresetGod(f, "viernesLibre");
    expect(f2.bloquesBloqueados).toEqual(["LU-D"]);
    expect(f2.presets).toContain("sinBloqueA");
    expect(f2.presets).not.toContain("viernesLibre");

    // menosDias cambia criterio a "dias" y optimoGod vuelve a "god"
    const fDias = aplicarPresetGod(f2, "menosDias");
    expect(fDias.orden).toBe("dias");
    const fGod = aplicarPresetGod(fDias, "optimoGod");
    expect(fGod.orden).toBe("god");
  });

  it("puntajeGod premia 0 ventanas, menos días, viernes libre y penaliza bloques extremos / sábado / 0 vacantes", () => {
    const mk = (
      codigo: string,
      bloques: SeccionOferta["bloques"],
      vacantes = 10,
    ): SeccionOferta => ({
      paquete: `${codigo}_VC01`,
      codigo,
      nombre: codigo,
      creditos: 5,
      sede: "S-SANTIAGO",
      seccion: "Sección 1",
      categoria: "Vacantes de Carrera",
      vacantes,
      profesor: "PROF",
      bloques,
    });

    const ideal = calcularMetricas([
      mk("R1", [
        { dia: "MA", bloque: "B", tipo: "catedra", descripcion: "C" },
        { dia: "MA", bloque: "C", tipo: "catedra", descripcion: "C" },
      ]),
      mk("R2", [
        { dia: "MI", bloque: "B", tipo: "catedra", descripcion: "C" },
        { dia: "JU", bloque: "B", tipo: "catedra", descripcion: "C" },
      ]),
    ]);
    const conVentanaYExtremo = calcularMetricas([
      mk("R1", [
        { dia: "LU", bloque: "A", tipo: "catedra", descripcion: "C" },
        { dia: "LU", bloque: "C", tipo: "catedra", descripcion: "C" },
      ]),
      mk("R2", [
        { dia: "VI", bloque: "H", tipo: "catedra", descripcion: "C" },
        { dia: "SA", bloque: "B", tipo: "catedra", descripcion: "C" },
      ], 0),
    ]);

    expect(ideal.puntajeGod).toBe(100);
    expect(ideal.viernesLibre).toBe(true);
    expect(ideal.todasConVacantes).toBe(true);

    expect(conVentanaYExtremo.ventanas).toBe(1);
    expect(conVentanaYExtremo.tieneSabado).toBe(true);
    expect(conVentanaYExtremo.viernesLibre).toBe(false);
    expect(conVentanaYExtremo.bloquesExtremos).toBe(2);
    expect(conVentanaYExtremo.todasConVacantes).toBe(false);
    expect(conVentanaYExtremo.puntajeGod).toBeLessThan(ideal.puntajeGod - 40);
  });

  it("set real de 6 ramos (CIT4000..CIT3100): diferencia puntajes sin colapsar a 0, soporta filtros avanzados y diagnostica conflictos", () => {
    const ramos6 = buscar(["CIT4000", "CIT2013", "CIT2113", "CIT2111", "CIT3000", "CIT3100"]);
    const estricto = generarHorarios(ramos6, filtrosPorDefecto(), 50);
    expect(estricto.totalEncontrados).toBe(15);
    expect(estricto.horarios[0].metricas.ventanas).toBe(6);
    expect(estricto.horarios[0].metricas.puntajeGod).toBeGreaterThan(0);
    expect(estricto.horarios[0].metricas.puntajeGod).toBeGreaterThan(
      estricto.horarios[estricto.horarios.length - 1].metricas.puntajeGod,
    );

    // Ignorar ayudantía solo en CIT3100 desbloquea el choque MI-G con CIT4000 sin ignorar el resto
    const solo3100 = generarHorarios(
      ramos6,
      { ...filtrosPorDefecto(), ignorarAyudantiasRamos: ["CIT3100"] },
      50,
    );
    expect(solo3100.totalEncontrados).toBeGreaterThan(estricto.totalEncontrados);
    expect(solo3100.horarios[0].metricas.ventanas).toBeLessThan(estricto.horarios[0].metricas.ventanas);

    // Ignorar todas las ayudantías baja de 6 ventanas a 1 ventana y desbloquea muchas más combinaciones
    const sinAyud = generarHorarios(ramos6, { ...filtrosPorDefecto(), ignorarAyudantias: true }, 50);
    expect(sinAyud.totalEncontrados).toBeGreaterThan(50);
    expect(sinAyud.horarios[0].metricas.ventanas).toBe(1);
    expect(sinAyud.horarios[0].metricas.puntajeGod).toBeGreaterThan(estricto.horarios[0].metricas.puntajeGod);

    // Filtro maxVentanas
    const maxV = generarHorarios(ramos6, { ...filtrosPorDefecto(), maxVentanas: 6 }, 50);
    expect(maxV.horarios.length).toBeGreaterThan(0);
    expect(maxV.horarios.every((h) => h.metricas.ventanas <= 6)).toBe(true);

    // Filtro diasBloqueados + desdeBloque / hastaBloque
    const fRango = {
      ...filtrosPorDefecto(),
      diasBloqueados: ["VI" as const],
      desdeBloque: "B" as const,
      hastaBloque: "F" as const,
    };
    const bloq = bloquesEfectivosBloqueados(fRango);
    expect(bloq).toContain("VI-C");
    expect(bloq).toContain("LU-A");
    expect(bloq).toContain("LU-G");
    expect(bloq).not.toContain("LU-B");

    // Diagnóstico de par en conflicto: si se excluye CIT3100_CA03, CIT3100 (MI-G) choca siempre con CIT4000 (MI-G)
    const conflicto = generarHorarios(
      buscar(["CIT4000", "CIT3100"]),
      { ...filtrosPorDefecto(), paquetesExcluidos: ["CIT3100_CA03"] },
      20,
    );
    expect(conflicto.horarios).toHaveLength(0);
    expect(conflicto.parEnConflicto).toEqual(["CIT4000", "CIT3100"]);

    // Preferencias de puntaje: priorizar evitar salir tarde favorece menos bloques G frente a minimizar ventanas
    const evitarTarde = generarHorarios(
      ramos6,
      {
        ...filtrosPorDefecto(),
        ignorarAyudantiasRamos: ["CIT3100"],
        preferenciasPuntaje: {
          evitarVentanas: "bajo",
          menosDias: "normal",
          evitarMadrugar: "normal",
          evitarTarde: "alto",
          diaLibrePreferido: "ninguno",
        },
      },
      20,
    );
    expect(evitarTarde.horarios.length).toBeGreaterThan(0);
    expect(evitarTarde.horarios[0].metricas.penalizacion).toBeLessThanOrEqual(
      evitarTarde.horarios[evitarTarde.horarios.length - 1].metricas.penalizacion,
    );
  });

  it("Modo Ayudante (ramoModoAyudante) conserva solo ayudantías (y labs opcional), guarda cátedra como referencia y no se ignora con ignorarAyudantias", () => {
    const cit2113 = oferta.ramos.find((r) => r.codigo === "CIT2113")!;
    const soloAyud = ramoModoAyudante(cit2113, false);
    expect(soloAyud.creditos).toBe(0);
    expect(soloAyud.secciones.length).toBeGreaterThan(0);
    for (const s of soloAyud.secciones) {
      expect(s.esPostulacionAyudante).toBe(true);
      expect(s.bloques.every((b) => b.tipo === "ayudantia" || b.tipo === "ayudantia_opcional")).toBe(true);
      expect(s.bloquesCatedraRef?.length).toBeGreaterThan(0);
    }

    const conLab = ramoModoAyudante(cit2113, true);
    expect(conLab.secciones[0].bloques.some((b) => b.tipo === "laboratorio")).toBe(true);

    // Aunque el estudiante tenga ignorarAyudantias: true para sus ramos, la postulación a ayudante SÍ respeta topes
    const res = generarHorarios(
      [soloAyud],
      { ...filtrosPorDefecto(), ignorarAyudantias: true },
      10,
    );
    expect(res.horarios.length).toBeGreaterThan(0);
    expect(res.horarios[0].metricas.diasConClases).toBeGreaterThan(0);
  });

  it("Modo Ayudante multi-sección permite elegir varias secciones del mismo ramo y permite topes con alerta", () => {
    const mkSec = (
      codigo: string,
      paquete: string,
      seccion: string,
      bloques: SeccionOferta["bloques"],
      esPostulacionAyudante = false,
      bloquesCatedraRef?: SeccionOferta["bloques"],
    ): SeccionOferta => ({
      paquete,
      codigo,
      nombre: `Ramo ${codigo}`,
      creditos: esPostulacionAyudante ? 0 : 5,
      sede: "S-SANTIAGO",
      seccion,
      categoria: "Vacantes de Carrera",
      vacantes: 20,
      profesor: "PROF TEST",
      bloques,
      ...(esPostulacionAyudante ? { esPostulacionAyudante: true } : {}),
      ...(bloquesCatedraRef ? { bloquesCatedraRef } : {}),
    });

    // Ramo aprobado con 3 secciones de ayudantía: S1 y S3 elegidas juntas (S1 choca con ramo regular CIT3000 en MI-D)
    const ramoAprobado = {
      codigo: "CIT2007",
      nombre: "BASES DE DATOS",
      creditos: 6,
      secciones: [
        mkSec("CIT2007", "CIT2007_CA01", "Sección 1", [
          { dia: "LU", bloque: "B", tipo: "catedra", descripcion: "CÁTEDRA 01" },
          { dia: "MI", bloque: "D", tipo: "ayudantia", descripcion: "AYUDANTÍA 01" },
        ]),
        mkSec("CIT2007", "CIT2007_CA02", "Sección 2", [
          { dia: "MA", bloque: "B", tipo: "catedra", descripcion: "CÁTEDRA 02" },
          { dia: "JU", bloque: "E", tipo: "ayudantia", descripcion: "AYUDANTÍA 02" },
        ]),
        mkSec("CIT2007", "CIT2007_CA03", "Sección 3", [
          { dia: "MI", bloque: "B", tipo: "catedra", descripcion: "CÁTEDRA 03" },
          { dia: "MI", bloque: "D", tipo: "ayudantia", descripcion: "AYUDANTÍA 03" },
        ]),
      ],
    };

    const ramoRegular = {
      codigo: "CIT3000",
      nombre: "ARQUITECTURA DE SISTEMAS",
      creditos: 5,
      secciones: [
        mkSec("CIT3000", "CIT3000_CA01", "Sección 1", [
          { dia: "MI", bloque: "D", tipo: "catedra", descripcion: "CÁTEDRA 01" },
        ]),
        mkSec("CIT3000", "CIT3000_CA02", "Sección 2", [
          { dia: "VI", bloque: "C", tipo: "catedra", descripcion: "CÁTEDRA 02" },
        ]),
      ],
    };

    const mapaRamos = new Map([
      [ramoAprobado.codigo, ramoAprobado],
      [ramoRegular.codigo, ramoRegular],
    ]);

    // 1. Multi-sección del mismo ramo aprobado (S1 y S3 de CIT2007)
    const secsAyud = resolverSeccionesAyudante(mapaRamos, {
      CIT2007: ["CIT2007_CA01", "CIT2007_CA03"],
    });
    expect(secsAyud).toHaveLength(2);
    expect(secsAyud.map((s) => s.paquete)).toEqual(["CIT2007_CA01", "CIT2007_CA03"]);
    expect(secsAyud.every((s) => s.esPostulacionAyudante)).toBe(true);
    expect(secsAyud.every((s) => (s.bloquesCatedraRef?.length ?? 0) > 0)).toBe(true);

    // 2. Detección de topes: CIT2007 S1 choca con CIT3000 en MI-D y también con CIT2007 S3 (ayud.) en MI-D
    const secRegularChoca = ramoRegular.secciones[0];
    const topes = detectarTopesAyudantias([secRegularChoca, ...secsAyud]);
    expect(topes.some((t) => !t.entreAyudantias && t.mensaje === "CIT2007 S1 choca con CIT3000 en MI-D")).toBe(true);
    expect(topes.some((t) => t.entreAyudantias && t.dia === "MI" && t.bloque === "D")).toBe(true);

    // 3. generarHorariosConAyudantias NO descarta el horario aunque haya topes y prioriza el que tiene menos topes
    const res = generarHorariosConAyudantias([ramoRegular], secsAyud, filtrosPorDefecto(), 10);
    expect(res.horarios).toHaveLength(2);
    // Primero queda CIT3000_CA02 (VI-C, 1 tope entre ayudantías) antes que CIT3000_CA01 (MI-D, 3 topes)
    expect(res.horarios[0].secciones[0].paquete).toBe("CIT3000_CA02");
    expect(res.horarios[1].secciones[0].paquete).toBe("CIT3000_CA01");
    // Ambos incluyen las 2 secciones de ayudantía elegidas
    expect(res.horarios[0].secciones).toHaveLength(3);
    expect(res.horarios[1].secciones).toHaveLength(3);

    // 4. Solo secciones de ayudantía (sin ramos regulares), incluso con tope entre ellas, se muestra igual
    const soloAyudRes = generarHorariosConAyudantias([], secsAyud, filtrosPorDefecto(), 10);
    expect(soloAyudRes.horarios).toHaveLength(1);
    expect(soloAyudRes.horarios[0].secciones).toHaveLength(2);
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
    expect(analizarRamoEnMalla(ctx, cbm1102).puedeSerCondicional).toBe(true);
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

    // 1 pendiente: Examen de Título (CIT4011, máx. 2), Memoria (CIT4012, máx. 1) y Taller Profesional (CIT4013, máx. 2)
    const menos1 = new Set(hastaS10.slice(1));
    expect(evaluarReglaTitulacion(cur, menos1, "CIT4011").ok).toBe(true);
    expect(evaluarReglaTitulacion(cur, menos1, "CIT4012").ok).toBe(true);
    expect(evaluarReglaTitulacion(cur, menos1, "CIT4013").ok).toBe(true);
    expect(evaluarReglaTitulacion(cur, menos1, "CIT4014").ok).toBe(false);

    // 2 pendientes: Examen de Título (CIT4011) y Taller Profesional (CIT4013)
    const menos2 = new Set(hastaS10.slice(2));
    expect(evaluarReglaTitulacion(cur, menos2, "CIT4011").ok).toBe(true);
    expect(evaluarReglaTitulacion(cur, menos2, "CIT4012").ok).toBe(false);
    expect(evaluarReglaTitulacion(cur, menos2, "CIT4013").ok).toBe(true);
    expect(evaluarReglaTitulacion(cur, menos2, "CIT4014").ok).toBe(false);

    // 3 pendientes: ninguna
    const menos3 = new Set(hastaS10.slice(3));
    expect(evaluarReglaTitulacion(cur, menos3, "CIT4011").ok).toBe(false);
    expect(evaluarReglaTitulacion(cur, menos3, "CIT4013").ok).toBe(false);
  });

  it("muestra regla oficial de Práctica I de verano (comunicado EIT 2025-2) al analizar CIT-2206 (Gestión Organizacional)", () => {
    const ramoGestion = oferta.ramos.find((r) => r.codigo === "CIT2206") ?? {
      codigo: "CIT2206",
      nombre: "GESTIÓN ORGANIZACIONAL",
      creditos: 5,
      secciones: [],
    };

    // Sin CIT-4000 aprobada (por defecto / dentro de febrero)
    const stBase = estadoInicial();
    const infoBase = analizarRamoEnMalla({ cur, st: stBase }, ramoGestion);
    expect(infoBase.mallaId).toBe("CIT-2206");
    expect(infoBase.estado).toBe("bloqueado");
    expect(infoBase.detalle).toContain("dentro de febrero");
    expect(infoBase.detalle).toContain("1 de marzo");
    expect(infoBase.detalle).toContain("práctica condicional");
    expect(infoBase.detalle).toContain("Prácticas EIT 2025-2");

    // Con cierrePracticaVerano = "febrero_o_despues" (después de febrero)
    const stDespues = Object.assign({}, estadoInicial(), { cierrePracticaVerano: "febrero_o_despues" as const });
    const infoDespues = analizarRamoEnMalla({ cur, st: stDespues }, ramoGestion);
    expect(infoDespues.detalle).toContain("después de febrero");
    expect(infoDespues.detalle).toContain("Prácticas EIT 2025-2");

    // Con CIT-4000 ya aprobada: no muestra el aviso de práctica de verano
    const aprConPractica = new Set(["CIT-4000"]);
    const infoConPractica = analizarRamoEnMalla({ cur, st: stDespues }, ramoGestion, aprConPractica);
    expect(infoConPractica.detalle ?? "").not.toContain("Prácticas EIT 2025-2");
  });
});
