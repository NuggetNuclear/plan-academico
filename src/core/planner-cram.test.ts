import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Ctx } from "./academic";
import { construirCurriculum, evaluarReglaPractica, evaluarReglaTitulacion, REGLAMENTO_UDP } from "./curriculum";
import {
  generarPlanCram,
  generarPlanes,
  generarPlanesIntensivos,
  generarPlanMegaCram,
  idsPendientes,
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

  it("Malla 2020 (desde S1): Full Cram ahorra al menos 1 semestre y MEGA CRAM ahorra aún más", () => {
    const ctx = ctxDe(malla2020);
    const { normal, cram, megaCram } = generarPlanesIntensivos(ctx);

    expect(normal).not.toBeNull();
    expect(cram).not.toBeNull();
    expect(megaCram).not.toBeNull();

    verificarIntegridadPlanIntensivo(ctx, cram!, false);
    verificarIntegridadPlanIntensivo(ctx, megaCram!, true);

    expect(cram!.semestresRestantes).toBeLessThan(normal!.semestresRestantes);
    expect(cram!.semestresAhorrados).toBe(normal!.semestresRestantes - cram!.semestresRestantes);
    expect(cram!.semestresAhorrados!).toBeGreaterThanOrEqual(1);
    expect(cram!.creditosMaximos).toBeLessThanOrEqual(36);

    expect(megaCram!.semestresRestantes).toBeLessThanOrEqual(cram!.semestresRestantes);
    expect(megaCram!.semestresAhorrados).toBe(normal!.semestresRestantes - megaCram!.semestresRestantes);
    expect(megaCram!.semestresAhorrados!).toBeGreaterThanOrEqual(2);
    expect(megaCram!.creditosMaximos).toBeLessThanOrEqual(42);

    // Cram nunca usa sobrecarga ni condicionales.
    expect(cram!.palancasUsadas?.some((p) => p.tipo === "sobrecarga")).toBe(false);
    expect(cram!.palancasUsadas?.some((p) => p.tipo === "condicional")).toBe(false);
    // Cram usa titulación en paralelo o verano/prácticas.
    expect(cram!.palancasUsadas?.some((p) => p.tipo === "titulacion-paralelo")).toBe(true);
    expect(cram!.palancasUsadas?.some((p) => p.tipo === "verano-practica" || p.tipo === "practica-deuda")).toBe(true);

    // MEGA CRAM etiqueta explícitamente sobrecarga y/o condicionales.
    expect(
      megaCram!.palancasUsadas?.some((p) => p.tipo === "sobrecarga" || p.tipo === "condicional"),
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

  it("Malla 2020 (estudiante en S6 con S1-S5 aprobados): MEGA CRAM ahorra semestres sobre tope 36 y Full Cram ahorra sobre carga nominal 30", () => {
    const marcas: Record<string, number> = {};
    malla2020.ramos.filter((r) => r.semestre <= 5).forEach((r) => (marcas[r.id] = r.semestre));

    // Con tope regular completo (36 cr): MEGA CRAM baja de 5 a 4 semestres con sobrecarga + titulación en paralelo.
    const ctx36 = ctxDe(malla2020, { semestreActual: 6, marcas });
    const normal36 = generarPlanes(ctx36)[0];
    const cram36 = generarPlanCram(ctx36)!;
    const mega36 = generarPlanMegaCram(ctx36)!;

    verificarIntegridadPlanIntensivo(ctx36, cram36, false);
    verificarIntegridadPlanIntensivo(ctx36, mega36, true);

    expect(cram36.semestresRestantes).toBeLessThanOrEqual(normal36.semestresRestantes);
    expect(mega36.semestresRestantes).toBeLessThan(normal36.semestresRestantes);
    expect(mega36.palancasUsadas?.some((p) => p.tipo === "titulacion-paralelo" && p.ramoId === "CIT-4002")).toBe(true);

    // Con carga nominal habitual (30 cr/sem): Full Cram ahorra ≥1 sem y MEGA CRAM ahorra ≥2 sem.
    const ctx30 = ctxDe(malla2020, { semestreActual: 6, marcas, maxCreditos: 30 });
    const { normal, cram, megaCram } = generarPlanesIntensivos(ctx30);
    expect(cram!.semestresRestantes).toBeLessThan(normal!.semestresRestantes);
    expect(megaCram!.semestresRestantes).toBeLessThan(cram!.semestresRestantes);
    expect(megaCram!.semestresAhorrados!).toBeGreaterThanOrEqual(2);
  });

  it("Malla 2026 (estudiante en S6 con S1-S5 aprobados): Full Cram y MEGA CRAM ahorran semestres respetando 30 cr de titulación", () => {
    const marcas: Record<string, number> = {};
    malla2026.ramos.filter((r) => r.semestre <= 5).forEach((r) => (marcas[r.id] = r.semestre));
    const ctx = ctxDe(malla2026, { semestreActual: 6, marcas });

    const normal = generarPlanes(ctx)[0];
    const cram = generarPlanCram(ctx)!;
    const mega = generarPlanMegaCram(ctx)!;

    verificarIntegridadPlanIntensivo(ctx, cram, false);
    verificarIntegridadPlanIntensivo(ctx, mega, true);

    expect(cram.semestresRestantes).toBeLessThan(normal.semestresRestantes);
    expect(cram.semestresAhorrados!).toBeGreaterThanOrEqual(1);
    expect(mega.semestresRestantes).toBeLessThanOrEqual(cram.semestresRestantes);
    expect(mega.semestresRestantes).toBeLessThan(normal.semestresRestantes);
    expect(
      mega.palancasUsadas?.some((p) => p.tipo === "sobrecarga" || p.tipo === "condicional" || p.tipo === "titulacion-paralelo"),
    ).toBe(true);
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
});
