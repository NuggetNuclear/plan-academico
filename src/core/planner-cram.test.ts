import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Ctx } from "./academic";
import { construirCurriculum, evaluarReglaPractica, evaluarReglaTitulacion, REGLAMENTO_UDP, tieneVeranoDespues } from "./curriculum";
import {
  generarPlanCram,
  generarPlanes,
  generarPlanesIntensivos,
  generarPlanMegaCram,
  idsPendientes,
  puedeMoverRamo,
  type Plan,
} from "./planner";
import { estadoInicial, type PlannerState } from "./state";
import type { MallaDef } from "./types";

const malla2020 = JSON.parse(readFileSync("public/carreras/inf.json", "utf8")) as MallaDef;
const malla2026 = JSON.parse(readFileSync("public/carreras/inf-nueva.json", "utf8")) as MallaDef;

function ctxDe(malla: MallaDef, cambios: Partial<PlannerState> = {}): Ctx {
  return { cur: construirCurriculum(malla), st: { ...estadoInicial(), ...cambios } };
}

/**
 * Verifica que un plan Cram / MEGA CRAM no tenga overflow, cubra todos los ramos pendientes sin duplicados,
 * respete los topes de créditos y no contenga ciclos ni saltos ilegales de prerrequisitos.
 */
function verificarIntegridadPlanIntensivo(ctx: Ctx, plan: Plan, permitirCondicionales: boolean) {
  expect(plan.semestres.some((s) => s.tipo === "overflow")).toBe(false);
  const pendientes = idsPendientes(ctx);
  const vistos = new Set<string>();
  const completados = new Set<string>(Object.keys(ctx.st.marcas));
  const tope = plan.topeCreditos ?? ctx.cur.maxCreditosSemestre;

  const periodos = plan.semestres.filter((s) => s.tipo === "futuro" || s.tipo === "verano");
  for (const sem of periodos) {
    if (sem.tipo === "futuro") {
      expect(sem.creditos).toBeLessThanOrEqual(tope);
    }
    const enEsteSem = new Set(sem.ramos.map((r) => r.id));
    const condicionalesSem = new Set(
      (sem.palancas ?? []).filter((p) => p.tipo === "condicional" && p.ramoId).map((p) => p.ramoId!),
    );
    const tieneTitParalelo = (sem.palancas ?? []).some((p) => p.tipo === "titulacion-paralelo");

    for (const r of sem.ramos) {
      expect(vistos.has(r.id)).toBe(false);
      vistos.add(r.id);

      if (r.viasTitulacion?.length) {
        if (tieneTitParalelo) {
          // Las prácticas deben estar aprobadas antes de titularse en paralelo.
          const evTit = evaluarReglaTitulacion(ctx.cur, completados);
          expect(evTit.practicasPendientes).toEqual([]);
          expect(evTit.faltan.length).toBeLessThanOrEqual(evTit.maxPendientes);
          // Todos los pendientes deben cursarse en este mismo semestre.
          evTit.faltan.forEach((fid) => expect(enEsteSem.has(fid)).toBe(true));
        } else {
          r.req.forEach((reqId) => expect(completados.has(reqId)).toBe(true));
        }
      } else if (r.reglaPractica) {
        const ev = evaluarReglaPractica(r, completados);
        expect(ev.ok).toBe(true);
        if (sem.tipo === "futuro") {
          ev.deuda.forEach((did) => expect(enEsteSem.has(did)).toBe(true));
        } else {
          expect(ev.deuda).toEqual([]);
        }
      } else if (condicionalesSem.has(r.id)) {
        expect(permitirCondicionales).toBe(true);
        // Cada prerrequisito faltante debe cursarse en este mismo semestre y no ser condicional (0 ciclos, máx. 1 salto).
        for (const reqId of r.req) {
          if (!completados.has(reqId)) {
            expect(enEsteSem.has(reqId)).toBe(true);
            expect(condicionalesSem.has(reqId)).toBe(false);
          }
        }
      } else {
        r.req.forEach((reqId) => expect(completados.has(reqId)).toBe(true));
      }
    }
    sem.ramos.forEach((r) => completados.add(r.id));
  }

  expect(vistos.size).toBe(pendientes.size);
}

describe("Reglamento UDP/EIT verificado y modos Full Cram / MEGA CRAM", () => {
  it("mantiene las constantes reglamentarias verificadas", () => {
    expect(REGLAMENTO_UDP.maxCreditosRegular).toBe(36);
    expect(REGLAMENTO_UDP.maxCreditosSobrecarga).toBe(42);
    expect(REGLAMENTO_UDP.maxCursosVeranoDEGE).toBe(1);
    expect(REGLAMENTO_UDP.maxPendientesTitulacion).toEqual({
      CIT4011: 2,
      CIT4012: 1,
      CIT4013: 2,
      CIT4014: 0,
    });
  });

  it("Malla 2020 (desde S1): Full Cram y MEGA CRAM respetan veranos reales y MEGA CRAM ahorra semestres", () => {
    const marzo2026 = new Date(2026, 2, 15);
    const ctx = ctxDe(malla2020);
    const { normal, cram, megaCram } = generarPlanesIntensivos(ctx, undefined, marzo2026);

    expect(normal).not.toBeNull();
    expect(cram).not.toBeNull();
    expect(megaCram).not.toBeNull();

    verificarIntegridadPlanIntensivo(ctx, cram!, false);
    verificarIntegridadPlanIntensivo(ctx, megaCram!, true);

    expect(cram!.semestresRestantes).toBeLessThanOrEqual(normal!.semestresRestantes);
    expect(cram!.semestresAhorrados).toBe(normal!.semestresRestantes - cram!.semestresRestantes);
    expect(cram!.creditosMaximos).toBeLessThanOrEqual(36);

    // Sin 2 semestres previos al tope con buen rendimiento, MEGA CRAM no activa sobrecarga (>36 cr).
    expect(megaCram!.semestresRestantes).toBeLessThanOrEqual(normal!.semestresRestantes);
    expect(megaCram!.creditosMaximos).toBeLessThanOrEqual(36);
    expect(megaCram!.palancasUsadas?.some((p) => p.tipo === "sobrecarga")).toBe(false);

    // Cram nunca usa sobrecarga ni condicionales.
    expect(cram!.palancasUsadas?.some((p) => p.tipo === "sobrecarga")).toBe(false);
    expect(cram!.palancasUsadas?.some((p) => p.tipo === "condicional")).toBe(false);
    // Cram usa palancas reglamentarias (verano DEGE, titulación en paralelo o prácticas en verano/sobrecupo).
    expect(cram!.palancasUsadas?.some((p) => p.tipo === "titulacion-paralelo" || p.tipo === "verano-dege")).toBe(true);
    expect(cram!.palancasUsadas?.some((p) => p.tipo === "verano-practica" || p.tipo === "practica-deuda" || p.tipo === "practica-sobrecupo")).toBe(true);

    // MEGA CRAM no activa sobrecarga sin 2 sem. al tope; usa palancas reglamentarias o condicionales.
    expect(
      megaCram!.palancasUsadas?.some(
        (p) => p.tipo === "condicional" || p.tipo === "titulacion-paralelo" || p.tipo === "verano-dege",
      ),
    ).toBe(true);
  });

  it("Malla 2026 (desde S1): Full Cram y MEGA CRAM ahorran semestres sin ciclos ni overflow", () => {
    const ctx = ctxDe(malla2026);
    const { normal, cram, megaCram } = generarPlanesIntensivos(ctx);

    expect(normal).not.toBeNull();
    expect(cram).not.toBeNull();
    expect(megaCram).not.toBeNull();

    verificarIntegridadPlanIntensivo(ctx, cram!, false);
    verificarIntegridadPlanIntensivo(ctx, megaCram!, true);

    expect(cram!.semestresRestantes).toBeLessThan(normal!.semestresRestantes);
    expect(cram!.semestresAhorrados!).toBeGreaterThanOrEqual(1);
    expect(cram!.creditosMaximos).toBeLessThanOrEqual(36);

    expect(megaCram!.semestresRestantes).toBeLessThanOrEqual(cram!.semestresRestantes);
    expect(megaCram!.semestresAhorrados!).toBeGreaterThanOrEqual(1);
    expect(megaCram!.creditosMaximos).toBeLessThanOrEqual(42);

    // En Malla 2026 las pasantías CIT-4300 / CIT-4301 se ubican en verano/sobrecupo.
    expect(
      cram!.palancasUsadas?.some(
        (p) => p.ramoId === "CIT-4300" || p.ramoId === "CIT-4301",
      ),
    ).toBe(true);
  });

  it("Malla 2020 (estudiante en S6 con S1-S5 aprobados): Full Cram y MEGA CRAM ahorran sobre carga nominal 30 y respetan veranos reales", () => {
    const agosto2026 = new Date(2026, 7, 15);
    const marcas: Record<string, number> = {};
    malla2020.ramos.filter((r) => r.semestre <= 5).forEach((r) => (marcas[r.id] = r.semestre));

    // Con tope regular completo (36 cr): sin inventar veranos en invierno, mantiene integridad y no empeora normal.
    const ctx36 = ctxDe(malla2020, { semestreActual: 6, marcas });
    const normal36 = generarPlanes(ctx36, undefined, agosto2026)[0];
    const cram36 = generarPlanCram(ctx36, undefined, undefined, agosto2026)!;
    const mega36 = generarPlanMegaCram(ctx36, undefined, undefined, agosto2026)!;

    verificarIntegridadPlanIntensivo(ctx36, cram36, false);
    verificarIntegridadPlanIntensivo(ctx36, mega36, true);

    expect(cram36.semestresRestantes).toBeLessThanOrEqual(normal36.semestresRestantes);
    expect(mega36.semestresRestantes).toBeLessThanOrEqual(cram36.semestresRestantes);

    // Con carga nominal habitual (30 cr/sem): Full Cram ahorra ≥1 sem y MEGA CRAM ahorra ≥1 sem.
    const ctx30 = ctxDe(malla2020, { semestreActual: 6, marcas, maxCreditos: 30 });
    const { normal, cram, megaCram } = generarPlanesIntensivos(ctx30, undefined, agosto2026);
    expect(cram!.semestresRestantes).toBeLessThan(normal!.semestresRestantes);
    expect(megaCram!.semestresRestantes).toBeLessThanOrEqual(cram!.semestresRestantes);
    expect(megaCram!.semestresAhorrados!).toBeGreaterThanOrEqual(1);
  });

  it("Malla 2026 (estudiante en S6 con S1-S5 aprobados): Full Cram y MEGA CRAM respetan veranos reales y requisito de sobrecarga", () => {
    const agosto2026 = new Date(2026, 7, 15);
    const marcas: Record<string, number> = {};
    malla2026.ramos.filter((r) => r.semestre <= 5).forEach((r) => (marcas[r.id] = r.semestre));
    const ctx = ctxDe(malla2026, {
      semestreActual: 6,
      marcas,
      periodos: [
        {
          tipo: "regular",
          numero: 4,
          ramos: [
            { uid: "u1", id: "CIT-2504", categorias: [], notaFinal: 5.5, creditos: 18 },
            { uid: "u2", id: "CIT-2307", categorias: [], notaFinal: 5.2, creditos: 18 },
          ],
        },
        {
          tipo: "regular",
          numero: 5,
          ramos: [
            { uid: "u3", id: "CIT-1410", categorias: [], notaFinal: 5.0, creditos: 18 },
            { uid: "u4", id: "CIT-2309", categorias: [], notaFinal: 5.4, creditos: 18 },
          ],
        },
      ],
    });

    const normal = generarPlanes(ctx, undefined, agosto2026)[0];
    const cram = generarPlanCram(ctx, undefined, undefined, agosto2026)!;
    const mega = generarPlanMegaCram(ctx, undefined, undefined, agosto2026)!;

    verificarIntegridadPlanIntensivo(ctx, cram, false);
    verificarIntegridadPlanIntensivo(ctx, mega, true);

    expect(cram.semestresRestantes).toBeLessThanOrEqual(normal.semestresRestantes);
    expect(mega.semestresRestantes).toBeLessThanOrEqual(cram.semestresRestantes);
    expect(mega.semestresRestantes).toBeLessThan(normal.semestresRestantes);
    expect(
      mega.palancasUsadas?.some((p) => p.tipo === "sobrecarga" || p.tipo === "condicional" || p.tipo === "titulacion-paralelo"),
    ).toBe(true);
  });

  it("permite Práctica II condicionada debiendo Evaluación de Proyectos TIC (CIT-2207) y Titulación en paralelo con Proyecto en TICs II (CIT-3203)", () => {
    const marcas: Record<string, number> = {};
    malla2020.ramos
      .filter((r) => r.semestre <= 8 && r.id !== "CIT-2207")
      .forEach((r) => (marcas[r.id] = r.semestre));
    // Dejamos S9/S10 electivos aprobados para comprobar el caso de <=2 pendientes con CIT-3203.
    ["CIT-33XY", "CIT-34XY", "CIT-34XZ", "CIT-33XZ"].forEach((id) => (marcas[id] = 10));
    const ctx = ctxDe(malla2020, { semestreActual: 9, marcas });
    const prac2 = ctx.cur.map["CIT-4001"];
    const ev = evaluarReglaPractica(prac2, new Set(Object.keys(marcas)));
    expect(ev.ok).toBe(true);
    expect(ev.deuda).toEqual(["CIT-2207"]);

    const cram = generarPlanCram(ctx)!;
    const semPrac2 = cram.semestres.find((s) => s.ramos.some((r) => r.id === "CIT-4001"))!;
    const semEval = cram.semestres.find((s) => s.ramos.some((r) => r.id === "CIT-2207"))!;
    expect(semPrac2.numero).toBe(semEval.numero);

    const semTit = cram.semestres.find((s) => s.ramos.some((r) => r.id === "CIT-4002"))!;
    const semTics2 = cram.semestres.find((s) => s.ramos.some((r) => r.id === "CIT-3203"))!;
    expect(semTit.numero).toBe(semTics2.numero);
  });

  it("Práctica condicionada con 1 deuda en paralelo se etiqueta con `practica-deuda` en Cram", () => {
    const marcas: Record<string, number> = {};
    // Todo S1-S4 aprobado salvo CIT-2008 (Desarrollo Web y Móvil).
    malla2020.ramos
      .filter((r) => r.semestre <= 4 && r.id !== "CIT-2008")
      .forEach((r) => (marcas[r.id] = r.semestre));
    const ctx = ctxDe(malla2020, { semestreActual: 5, marcas });
    const cram = generarPlanCram(ctx)!;

    verificarIntegridadPlanIntensivo(ctx, cram, false);
    const palPractica = cram.palancasUsadas?.find((p) => p.ramoId === "CIT-4000");
    expect(palPractica).toBeDefined();
    expect(palPractica!.tipo).toBe("practica-deuda");
    expect(palPractica!.relacionados).toEqual(["CIT-2008"]);
  });

  it("evaluarReglaTitulacion exige prácticas aprobadas y respeta maxPendientes verificado (CIT4011=2)", () => {
    const cur = construirCurriculum(malla2020);
    const hasta10SinPractica = new Set(
      cur.ramos.filter((r) => r.semestre <= 10 && r.id !== "CIT-4001").map((r) => r.id),
    );
    const evSinPractica = evaluarReglaTitulacion(cur, hasta10SinPractica, "CIT4011");
    expect(evSinPractica.maxPendientes).toBe(2);
    expect(evSinPractica.practicasPendientes).toEqual(["CIT-4001"]);
    expect(evSinPractica.ok).toBe(false);

    const hasta10Con2Pendientes = new Set(
      cur.ramos
        .filter((r) => r.semestre <= 10 && r.id !== "CIT-33XY" && r.id !== "CIT-34XY")
        .map((r) => r.id),
    );
    const evOk = evaluarReglaTitulacion(cur, hasta10Con2Pendientes, "CIT4011");
    expect(evOk.ok).toBe(true);
    expect(evOk.faltan.sort()).toEqual(["CIT-33XY", "CIT-34XY"]);
  });

  it("práctica de verano dentro de febrero habilita CIT-2206 de inmediato; después de febrero la corre 1 semestre (Normal, Full Cram y MEGA CRAM)", () => {
    const marcas: Record<string, number> = {};
    // Todo S1-S6 aprobado salvo CIT-4000: CIT-4000 se hace en Verano 6 antes de entrar a S7,
    // donde CIT-2206 (Gestión Organizacional) corresponde directamente en S7.
    malla2020.ramos
      .filter((r) => r.semestre <= 6 && r.id !== "CIT-4000")
      .forEach((r) => (marcas[r.id] = r.semestre));

    const semDe = (plan: Plan, id: string) =>
      plan.semestres.find((s) => s.ramos.some((r) => r.id === id))!;

    // Fecha en 1.er semestre (marzo): S7 es 1.er sem., así que S6 fue 2.º sem. y Verano 6 sí es verano real (Ene–Feb).
    const marzo2026 = new Date(2026, 2, 15);

    // 1. Modo Normal con modoPractica = "verano"
    const ctxAntesNormal = ctxDe(malla2020, {
      semestreActual: 7,
      marcas,
      modoPractica: "verano",
      cierrePracticaVerano: "antes_febrero",
    });
    const planAntesNormal = generarPlanes(ctxAntesNormal, undefined, marzo2026)[0];
    const verAntesN = semDe(planAntesNormal, "CIT-4000");
    const gesAntesN = semDe(planAntesNormal, "CIT-2206");
    expect(verAntesN.tipo).toBe("verano");
    expect(gesAntesN.numero).toBe(7);

    const ctxDespuesNormal = ctxDe(malla2020, {
      semestreActual: 7,
      marcas,
      modoPractica: "verano",
      cierrePracticaVerano: "febrero_o_despues",
    });
    const planDespuesNormal = generarPlanes(ctxDespuesNormal, undefined, marzo2026)[0];
    const verDespuesN = semDe(planDespuesNormal, "CIT-4000");
    const gesDespuesN = semDe(planDespuesNormal, "CIT-2206");
    expect(verDespuesN.tipo).toBe("verano");
    expect(gesDespuesN.numero).toBeGreaterThanOrEqual(verDespuesN.numero + 2);
    expect(verDespuesN.palancas?.some((p) => p.tipo === "practica-verano-tardia")).toBe(true);
    expect(puedeMoverRamo(ctxDespuesNormal, planDespuesNormal, "CIT-2206", gesDespuesN.numero, 7)).toBe(false);

    // 2. Full Cram y MEGA CRAM
    const ctxAntesCram = ctxDe(malla2020, {
      semestreActual: 7,
      marcas,
      cierrePracticaVerano: "antes_febrero",
    });
    const cramAntes = generarPlanCram(ctxAntesCram, undefined, undefined, marzo2026)!;
    const megaAntes = generarPlanMegaCram(ctxAntesCram, undefined, undefined, marzo2026)!;
    expect(semDe(cramAntes, "CIT-4000").tipo).toBe("verano");
    expect(semDe(cramAntes, "CIT-2206").numero).toBe(7);
    expect(semDe(megaAntes, "CIT-2206").numero).toBe(7);

    const ctxDespuesCram = ctxDe(malla2020, {
      semestreActual: 7,
      marcas,
      cierrePracticaVerano: "febrero_o_despues",
    });
    const cramDespues = generarPlanCram(ctxDespuesCram, undefined, undefined, marzo2026)!;
    const megaDespues = generarPlanMegaCram(ctxDespuesCram, undefined, undefined, marzo2026)!;
    verificarIntegridadPlanIntensivo(ctxDespuesCram, cramDespues, false);
    verificarIntegridadPlanIntensivo(ctxDespuesCram, megaDespues, true);

    const verCram = semDe(cramDespues, "CIT-4000");
    const gesCram = semDe(cramDespues, "CIT-2206");
    expect(verCram.tipo).toBe("verano");
    expect(gesCram.numero).toBeGreaterThanOrEqual(verCram.numero + 2);
    expect(cramDespues.palancasUsadas?.some((p) => p.tipo === "practica-verano-tardia")).toBe(true);

    const verMega = semDe(megaDespues, "CIT-4000");
    const gesMega = semDe(megaDespues, "CIT-2206");
    expect(verMega.tipo).toBe("verano");
    expect(gesMega.numero).toBeGreaterThanOrEqual(verMega.numero + 2);
    expect(megaDespues.palancasUsadas?.some((p) => p.tipo === "practica-verano-tardia")).toBe(true);
  });

  it("NO permite tomar CIT-2206 en paralelo ni al semestre inmediato cuando CIT-4000 es condicional (con 1 ramo de deuda)", () => {
    const marcas: Record<string, number> = {};
    // Todo S1-S4 aprobado salvo CIT-2008: CIT-4000 se cursa condicional con CIT-2008 en deuda.
    malla2020.ramos
      .filter((r) => r.semestre <= 4 && r.id !== "CIT-2008")
      .forEach((r) => (marcas[r.id] = r.semestre));

    const semDe = (plan: Plan, id: string) =>
      plan.semestres.find((s) => s.ramos.some((r) => r.id === id))!;

    // Normal en verano (marzo: S4 fue 2.º sem.): CIT-4000 con deuda CIT-2008 NO puede ir en Verano 4;
    // se agenda tras aprobar CIT-2008 y CIT-2206 va estrictamente después de CIT-4000.
    const marzo2026 = new Date(2026, 2, 15);
    const ctxVeranoDeuda = ctxDe(malla2020, {
      semestreActual: 5,
      marcas,
      modoPractica: "verano",
      cierrePracticaVerano: "antes_febrero",
    });
    const planVeranoDeuda = generarPlanes(ctxVeranoDeuda, undefined, marzo2026)[0];
    const ver4000 = semDe(planVeranoDeuda, "CIT-4000");
    const ges2206N = semDe(planVeranoDeuda, "CIT-2206");
    expect(ver4000.numero).toBeGreaterThan(4);
    expect(ges2206N.numero).toBeGreaterThan(ver4000.numero);

    // MEGA CRAM: CIT-4000 condicional en S5 -> CIT-2206 NO puede ir en S5 (ni por levantamiento condicional).
    const ctxMegaDeuda = ctxDe(malla2020, {
      semestreActual: 5,
      marcas,
      cierrePracticaVerano: "antes_febrero",
    });
    const megaDeuda = generarPlanMegaCram(ctxMegaDeuda, undefined, undefined, marzo2026)!;
    verificarIntegridadPlanIntensivo(ctxMegaDeuda, megaDeuda, true);
    const sem4000M = semDe(megaDeuda, "CIT-4000");
    const sem2206M = semDe(megaDeuda, "CIT-2206");
    expect(sem2206M.numero).toBeGreaterThan(sem4000M.numero);
  });

  it("NUNCA ubica semestres de verano en intersemestre de invierno (solo tras 2.º semestre calendario) y usa práctica contigua en paralelo si cae en invierno", () => {
    const marcas: Record<string, number> = {};
    malla2020.ramos.filter((r) => r.semestre <= 6 && r.id !== "CIT-4000").forEach((r) => (marcas[r.id] = r.semestre));

    for (const hoy of [new Date(2026, 2, 15), new Date(2026, 10, 15)]) {
      const ctx = ctxDe(malla2020, { semestreActual: 7, marcas, modoPractica: "verano" });
      const normal = generarPlanes(ctx, undefined, hoy)[0];
      const cram = generarPlanCram(ctx, undefined, undefined, hoy)!;
      const mega = generarPlanMegaCram(ctx, undefined, undefined, hoy)!;

      for (const plan of [normal, cram, mega]) {
        for (const s of plan.semestres) {
          if (s.tipo === "verano") {
            expect(tieneVeranoDespues(ctx.st.semestreActual, s.numero, ctx.st.congelaciones, hoy)).toBe(true);
          }
        }
      }
    }

    // En noviembre (2.º sem.), S7 es 2.º sem. y S6 fue 1.er sem. (invierno): no inventa Verano 6,
    // así que Full Cram programa CIT-4000 contigua en paralelo al semestre S7 (sobrecupo).
    const noviembre2026 = new Date(2026, 10, 15);
    const ctxInvierno = ctxDe(malla2020, { semestreActual: 7, marcas });
    const cramInvierno = generarPlanCram(ctxInvierno, undefined, undefined, noviembre2026)!;
    const sem4000 = cramInvierno.semestres.find((s) => s.ramos.some((r) => r.id === "CIT-4000"))!;
    expect(sem4000.tipo).toBe("futuro");
    expect(sem4000.numero).toBe(7);
    expect(cramInvierno.palancasUsadas?.some((p) => p.ramoId === "CIT-4000" && p.tipo === "practica-sobrecupo")).toBe(true);
  });

  it("permite configurar cada práctica de forma independiente (una en verano y otra en carga/sobrecupo) y bloquea dependientes si el cierre es tardío", () => {
    const marcas: Record<string, number> = {};
    malla2020.ramos
      .filter((r) => r.semestre <= 6 && r.id !== "CIT-4000")
      .forEach((r) => (marcas[r.id] = r.semestre));

    const marzo2026 = new Date(2026, 2, 15);
    const ctx = ctxDe(malla2020, {
      semestreActual: 7,
      marcas,
      modoPractica: "carga",
      modoPracticas: {
        "CIT-4000": "verano",
        "CIT-4001": "sobrecupo",
      },
      cierrePracticasVerano: {
        "CIT-4000": "febrero_o_despues",
        "CIT-4001": "antes_febrero",
      },
    });
    const plan = generarPlanes(ctx, undefined, marzo2026)[0];
    const sem4000 = plan.semestres.find((s) => s.ramos.some((r) => r.id === "CIT-4000"))!;
    const sem4001 = plan.semestres.find((s) => s.ramos.some((r) => r.id === "CIT-4001"))!;
    const sem2206 = plan.semestres.find((s) => s.ramos.some((r) => r.id === "CIT-2206"))!;

    // CIT-4000 va en verano (independiente de modoPractica="carga"), y como cierra después de febrero bloquea CIT-2206 en S7.
    expect(sem4000.tipo).toBe("verano");
    expect(sem2206.numero).toBeGreaterThanOrEqual(sem4000.numero + 2);
    expect(puedeMoverRamo(ctx, plan, "CIT-2206", sem2206.numero, 7)).toBe(false);

    // CIT-4001 NO va en verano: se ubica en un semestre regular (futuro) en modo sobrecupo.
    expect(sem4001.tipo).toBe("futuro");

    // Mover un ramo independiente (ej. CIT-33XX) a otro semestre regular anterior a titulación NO debe romper los requisitos.
    const semTit = plan.semestres.find((s) => s.ramos.some((r) => r.id === "CIT-4002"))!;
    const sem33 = plan.semestres.find((s) => s.tipo === "futuro" && s.ramos.some((r) => r.id === "CIT-33XX"));
    const semDest = plan.semestres.find(
      (s) => s.tipo === "futuro" && s.numero !== sem33?.numero && s.numero < semTit.numero && s.creditos + 6 <= 36,
    );
    if (sem33 && semDest) {
      expect(puedeMoverRamo(ctx, plan, "CIT-33XX", sem33.numero, semDest.numero)).toBe(true);
    }
  });

  it("electivosAlFinal pospone electivos profesionales a semestres posteriores sin alargar el egreso", () => {
    const marcas: Record<string, number> = {};
    malla2020.ramos
      .filter((r) => r.semestre <= 6)
      .forEach((r) => (marcas[r.id] = r.semestre));
    const marzo2026 = new Date(2026, 2, 15);
    const ctxSin = ctxDe(malla2020, { semestreActual: 7, marcas, electivosAlFinal: false });
    const ctxCon = ctxDe(malla2020, { semestreActual: 7, marcas, electivosAlFinal: true });

    const planSin = generarPlanes(ctxSin, undefined, marzo2026)[0];
    const planCon = generarPlanes(ctxCon, undefined, marzo2026)[0];

    expect(planCon.semestresRestantes).toBeLessThanOrEqual(planSin.semestresRestantes);
    const electivosEnPrimerSem = (p: Plan) =>
      (p.semestres.find((s) => s.tipo === "futuro")?.ramos ?? []).filter((r) => r.area === "ELE").length;
    expect(electivosEnPrimerSem(planCon)).toBeLessThanOrEqual(electivosEnPrimerSem(planSin));

    const cramSin = generarPlanCram(ctxSin, undefined, undefined, marzo2026)!;
    const cramCon = generarPlanCram(ctxCon, undefined, undefined, marzo2026)!;
    expect(cramCon.semestresRestantes).toBeLessThanOrEqual(cramSin.semestresRestantes);
    expect(electivosEnPrimerSem(cramCon)).toBeLessThanOrEqual(electivosEnPrimerSem(cramSin));
  });
});
