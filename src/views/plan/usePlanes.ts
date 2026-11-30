import { useMemo, useRef } from "react";
import { auditarPlanGuardado, generarPlanes, planDesdeGuardado, type AuditoriaPlanGuardado, type Plan } from "../../core/planner";
import { firmaPlanificacion, useApp, useCtx } from "../../store/app";

/**
 * Planes recomendados. Se recalculan solo cuando cambia algo que los afecta (o el escenario
 * simulado de ramos en curso), así los ajustes hechos a mano (mover, intercambiar) se conservan.
 */
export function usePlanes(reprobadosOverride?: ReadonlySet<string>) {
  const ctx = useCtx();
  const editados = useApp((s) => s.planesEditados);
  const setEditados = useApp((s) => s.setPlanesEditados);
  const firmaBase = useMemo(() => firmaPlanificacion(ctx), [ctx]);
  const claveOverride = reprobadosOverride ? [...reprobadosOverride].sort().join(",") : null;
  const firma = claveOverride === null ? firmaBase : `${firmaBase}|sim:${claveOverride}`;
  const ref = useRef({ ctx, reprobadosOverride });
  ref.current = { ctx, reprobadosOverride };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const generados = useMemo(() => generarPlanes(ref.current.ctx, ref.current.reprobadosOverride), [firma]);
  const vigentes = editados?.firma === firma;
  const planes = vigentes ? editados.planes : generados;
  const guardado = useMemo(() => (ctx.st.planFijado ? planDesdeGuardado(ctx, ctx.st.planFijado) : null), [ctx]);
  const auditoriaGuardado: AuditoriaPlanGuardado | null = useMemo(
    () => (guardado ? auditarPlanGuardado(ctx, guardado, reprobadosOverride) : null),
    [ctx, guardado, reprobadosOverride],
  );

  return {
    planes,
    guardado,
    auditoriaGuardado,
    actualizarPlan: (idx: number, plan: Plan) => {
      const lista = [...planes];
      lista[idx] = plan;
      setEditados({ firma, planes: lista });
    },
    /** Vuelve una opción a como la generó la app, sin tocar los cambios hechos en las demás. */
    restaurar: (idx: number) => {
      const lista = [...planes];
      lista[idx] = generados[idx];
      setEditados(lista.every((p, i) => p === generados[i]) ? null : { firma, planes: lista });
    },
    /** Si esa opción tiene cambios hechos a mano. */
    editado: (idx: number) => vigentes && planes[idx] !== generados[idx],
  };
}

/** Semestres que faltan y el último con ramos por cursar (incluye los que aún no caben). */
export function restantesDe(plan: Plan): { n: number; ultimo: number | null } {
  const futuros = plan.semestres.filter((s) => s.tipo === "futuro" || s.tipo === "overflow");
  return { n: futuros.length, ultimo: futuros.at(-1)?.numero ?? null };
}

/** Semestres que faltan según tu plan guardado (si sigue vigente) o el recomendado. */
export function semestresRestantes(
  planes: Plan[],
  guardado: Plan | null,
  auditoriaGuardado?: AuditoriaPlanGuardado | null,
): { n: number; ultimo: number | null; fuente: "guardado" | "recomendado" | "replanificado" | null } {
  const guardadoDesactualizado = !!guardado && !!auditoriaGuardado && !auditoriaGuardado.valido;
  if (guardadoDesactualizado && planes[0]) {
    return { ...restantesDe(planes[0]), fuente: "replanificado" };
  }
  const plan = guardado ?? planes[0] ?? null;
  if (!plan) return { n: 0, ultimo: null, fuente: null };
  return { ...restantesDe(plan), fuente: guardado ? "guardado" : "recomendado" };
}
