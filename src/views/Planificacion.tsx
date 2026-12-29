import {
  ArrowLeftRight,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  FileDown,
  Flag,
  Flame,
  FlaskConical,
  GraduationCap,
  Minus,
  MoveRight,
  PenLine,
  Plus,
  RotateCcw,
  Route,
  Settings2,
  ShieldAlert,
  Sparkles,
  Sun,
  TriangleAlert,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  cerradosReprobadosActual,
  idsReprobandoCurso,
  listaNombres,
  nombreRamo,
  ramosEnCursoDetalle,
  siglaRamo,
  situacionSemestreUDP,
  type RamoEnCurso,
} from "../core/academic";
import { fechaEgreso, nombrePeriodoCalendario, REGLAMENTO_UDP, rutaCritica } from "../core/curriculum";
import { fmtNota, fmtPct, plural } from "../core/format";
import {
  analizarImpactoCurso,
  creditosSobrecupo,
  deudaPracticaEnPlan,
  esPracticaSobrecupo,
  generarPlanCram,
  generarPlanMegaCram,
  guardarPlan,
  idsPendientes,
  intentosFallidosProyectados,
  intercambiar,
  maxCreditos,
  motivoBloqueoMovimiento,
  moverRamo,
  nuevoSemestreNumero,
  planCoincide,
  puedeMoverRamo,
  reprobadosEfectivosCurso,
  type AuditoriaPlanGuardado,
  type ModoPlan,
  type Plan,
  type ResumenImpactoCurso,
  type SemestrePlan,
  type TipoPalanca,
} from "../core/planner";
import type { CierrePracticaVerano, ModoPractica } from "../core/state";
import type { Ramo } from "../core/types";
import { abrirImpresion, escaparHTML } from "../lib/imprimir";
import { useApp, useCtx } from "../store/app";
import { confirmar, toast, useUI } from "../store/ui";
import { colorTipo } from "../ui/comun";
import { OpcionMenu, Popover } from "../ui/overlays";
import { Aviso, Boton, Insignia, Tarjeta, cx } from "../ui/primitives";
import { TutorialGuia, type PasoTutorial } from "../ui/TutorialGuia";
import { letrasCausal } from "./riesgoCausal";
import { restantesDe, usePlanes } from "./plan/usePlanes";

const PASOS_PLANIFICACION: PasoTutorial[] = [
  {
    titulo: "Compara ritmos de egreso",
    descripcion:
      "Alterna entre Ritmo normal, Acelerado (sin sobrecarga) y Máxima velocidad (con sobrecarga y solicitudes) para ver cuándo terminarías.",
  },
  {
    titulo: "Ajusta créditos o mueve ramos",
    descripcion:
      "En Ritmo normal puedes cambiar tu límite de créditos por semestre y tocar «Cambiar ramos de semestre» para acomodar tu carga.",
  },
  {
    titulo: "Simula tu semestre actual",
    descripcion:
      "En el panel de ramos en curso cambia entre «Apruebo» y «Repruebo» para ver si se atrasa tu egreso, sin modificar tus notas reales.",
  },
  {
    titulo: "Guarda tu ruta",
    descripcion:
      "Cuando encuentres un plan que te acomode, presiona «Guardar este plan» para seguirlo desde Inicio.",
  },
];

/** Qué plan se está mirando: el guardado o uno de los generados. Se conserva al cambiar de sección. */
type Viendo = "guardado" | number;
let viendoRecordado: Viendo | null = null;
let modoRecordado: ModoPlan = "normal";

function tonoPalanca(tipo: TipoPalanca): "danger" | "warn" | "acento" | "ok" | "info" {
  switch (tipo) {
    case "sobrecarga":
    case "condicional":
      return "danger";
    case "titulacion-paralelo":
      return "acento";
    case "practica-deuda":
    case "practica-verano-tardia":
      return "warn";
    case "practica-sobrecupo":
      return "info";
    case "verano-practica":
    case "verano-dege":
      return "ok";
  }
}

/** Selector visual de modo de planificación: Normal, Full Cram y MEGA CRAM. */
function SelectorModoPlan({
  modo,
  onCambiar,
  planNormal,
  planCram,
  planMega,
}: {
  modo: ModoPlan;
  onCambiar: (m: ModoPlan) => void;
  planNormal: Plan | null;
  planCram: Plan | null;
  planMega: Plan | null;
}) {
  const ctx = useCtx();
  const baseSem = planNormal?.semestresRestantes ?? 0;

  const tarjetas: {
    id: ModoPlan;
    titulo: string;
    subtitulo: string;
    plan: Plan | null;
    icono: typeof Flag;
    etiquetaTope: string;
    acento: string;
  }[] = [
    {
      id: "normal",
      titulo: "Ritmo normal",
      subtitulo: "Estándar y editable",
      plan: planNormal,
      icono: Flag,
      etiquetaTope: `Hasta ${maxCreditos(ctx)} cr/sem`,
      acento: "border-accent bg-accent-soft/55",
    },
    {
      id: "cram",
      titulo: "Acelerado",
      subtitulo: "Full Cram · intensivo sin sobrecarga ni solicitudes",
      plan: planCram,
      icono: Zap,
      etiquetaTope: `${REGLAMENTO_UDP.maxCreditosRegular} cr · Verano + Titulación`,
      acento: "border-ok bg-ok-soft/55",
    },
    {
      id: "mega-cram",
      titulo: "Máxima velocidad",
      subtitulo: "MEGA CRAM · sobrecarga y ramos condicionales",
      plan: planMega,
      icono: Flame,
      etiquetaTope: `${REGLAMENTO_UDP.maxCreditosSobrecarga} cr · Sobrecarga + Condicional`,
      acento: "border-danger bg-danger-soft/55",
    },
  ];

  return (
    <section aria-label="Modo de planificación" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
      {tarjetas.map((t) => {
        const Icono = t.icono;
        const activo = modo === t.id;
        const p = t.plan;
        const { n, ultimo } = p ? restantesDe(p) : { n: 0, ultimo: null };
        const ahorra = t.id !== "normal" && p ? Math.max(0, baseSem - n) : 0;
        return (
          <button
            key={t.id}
            type="button"
            aria-pressed={activo}
            disabled={!p}
            onClick={() => onCambiar(t.id)}
            className={cx(
              "flex flex-col items-start gap-1.5 rounded-2xl border p-3.5 text-left transition-all disabled:opacity-45",
              activo ? cx(t.acento, "shadow-soft ring-1 ring-inset ring-black/5") : "border-line bg-surface hover:bg-surface-2",
            )}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[14px] font-extrabold tracking-tight text-fg">
                <Icono
                  aria-hidden="true"
                  className={cx(
                    "size-4 shrink-0",
                    t.id === "mega-cram" ? "text-danger" : t.id === "cram" ? "text-ok" : "text-accent",
                  )}
                />
                {t.titulo}
              </span>
              {ahorra > 0 ? (
                <Insignia tono={t.id === "mega-cram" ? "danger" : "ok"}>
                  −{plural(ahorra, "semestre")}
                </Insignia>
              ) : activo ? (
                <Insignia tono="acento">Activo</Insignia>
              ) : null}
            </div>
            <p className="text-[12px] font-medium text-fg-2">{t.subtitulo}</p>
            {p && ultimo !== null ? (
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[12px] text-fg-3">
                <span className="font-bold text-fg tabular">{plural(n, "semestre")}</span>
                <span>· Egreso: {fechaEgreso(ctx.st.semestreActual, ultimo, ctx.st.congelaciones)}</span>
              </div>
            ) : null}
            <p className="text-[11px] font-semibold text-fg-3">{t.etiquetaTope}</p>
          </button>
        );
      })}
    </section>
  );
}

/** Resumen de todas las palancas y trámites reglamentarios usados en Cram / MEGA CRAM. */
function ResumenPalancas({ plan }: { plan: Plan }) {
  const palancas = plan.palancasUsadas ?? [];
  if (palancas.length === 0) return null;

  const conteos = new Map<TipoPalanca, { etiqueta: string; count: number; tramite: string }>();
  for (const p of palancas) {
    const prev = conteos.get(p.tipo);
    if (prev) prev.count++;
    else conteos.set(p.tipo, { etiqueta: p.etiqueta, count: 1, tramite: p.tramite });
  }

  return (
    <details className="card group" open={plan.modo === "mega-cram" || undefined}>
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-5 py-3.5 text-[13.5px] font-bold [&::-webkit-details-marker]:hidden">
        <GraduationCap aria-hidden="true" className="size-4 text-accent" />
        <span>
          Trámites y solicitudes requeridas ({palancas.length})
          <span className="font-normal text-fg-2"> · qué debes solicitar en la EIT / UDP</span>
        </span>
        <ChevronDown aria-hidden="true" className="ml-auto size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-2.5 px-5 pb-4">
        <div className="flex flex-wrap gap-1.5">
          {[...conteos.entries()].map(([tipo, info]) => (
            <Insignia key={tipo} tono={tonoPalanca(tipo)} title={info.tramite}>
              {info.etiqueta}
              {info.count > 1 && ` ×${info.count}`}
            </Insignia>
          ))}
        </div>
        <ul className="divide-y divide-line rounded-2xl bg-surface-2/70 px-3.5 text-[12.5px]">
          {palancas.map((p, idx) => (
            <li key={`${p.tipo}-${p.semestre}-${p.ramoId ?? idx}`} className="py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Insignia tono={tonoPalanca(p.tipo)}>{p.etiqueta}</Insignia>
                <span className="font-bold text-fg">
                  {p.tipo === "verano-dege" || p.tipo === "verano-practica" ? `Verano ${p.semestre}` : `Semestre ${p.semestre}`}
                </span>
              </div>
              <p className="mt-1 font-medium text-fg">{p.detalle}</p>
              <p className="mt-0.5 text-[11.5px] text-fg-2">{p.tramite}</p>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

/** Redondea hacia arriba una nota necesaria para nunca mostrar menos de lo que de verdad hace falta. */
const arriba = (x: number, dec = 1) => Math.ceil(x * 10 ** dec - 1e-9) / 10 ** dec;

function setsIguales(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function etiquetaSemestre(sem: SemestrePlan, verano: string) {
  if (sem.tipo === "cursando") return `Semestre ${sem.numero} · en curso`;
  if (sem.tipo === "overflow") return "Por definir";
  if (sem.tipo === "verano") return `${verano} ${sem.numero}`;
  return `Semestre ${sem.numero}`;
}

function exportarPlan(plan: Plan, titulo: string, carrera: string, verano: string, nombre: (id: string) => string, sigla: (id: string) => string) {
  const filas = plan.semestres
    .map(
      (s) =>
        `<tr><td style="white-space:nowrap;font-weight:700">${escaparHTML(etiquetaSemestre(s, verano))}</td><td>${s.ramos.map((r) => `<span class="mono">${escaparHTML(sigla(r.id))}</span> ${escaparHTML(nombre(r.id))}`).join("<br>")}</td><td class="num">${s.creditos} cr</td></tr>`,
    )
    .join("");
  abrirImpresion(titulo, carrera, `<table><tr><th style="width:150px">Periodo</th><th>Ramos</th><th style="width:70px">Créditos</th></tr>${filas}</table>`);
}

function textoEstadoCurso(r: RamoEnCurso): { texto: string; tono: "ok" | "warn" | "danger" | "neutro" } {
  const c = r.calculo;
  switch (r.rendimiento) {
    case "asegurado":
      return { texto: c?.nfActual != null ? `4,0 asegurado (${fmtNota(c.nfActual)})` : "4,0 asegurado", tono: "ok" };
    case "aprobando":
      return {
        texto: `Vas con ${fmtNota(c?.nfActual)} (${fmtPct(c?.pesoEvaluado ?? 0)}% eval.)`,
        tono: "ok",
      };
    case "reprobando":
      return {
        texto:
          c?.necesaria != null && c.restante > 0
            ? `Vas con ${fmtNota(c.nfActual)} · necesitas ${fmtNota(arriba(c.necesaria, 1))} en el ${fmtPct(c.restante)}% restante`
            : `Vas con ${fmtNota(c?.nfActual)} · reprobando`,
        tono: "danger",
      };
    case "perdido":
      return {
        texto:
          c?.examen?.habilitacion === "no-habilitado"
            ? "Sin derecho a examen · reprobado"
            : c?.reqFallidos.length
              ? `Requisito bajo 4,0 (${c.reqFallidos.join(", ")})`
              : "Ya no alcanza el 4,0 con lo que queda",
        tono: "danger",
      };
    case "sin-notas":
      return { texto: "Sin notas aún en Notas", tono: "neutro" };
  }
}

/** Panel de ramos en curso: detecta los reprobando y permite simular qué pasa si apruebas o repruebas cada uno. */
function PanelRamosEnCurso({
  enCurso,
  cerradosMal,
  realesReprobando,
  reprobadosActivos,
  repEfectivos,
  esSimulacion,
  esGuardado,
  impacto,
  onAlternar,
  onRestaurar,
  onVerSugerido,
}: {
  enCurso: RamoEnCurso[];
  cerradosMal: { ramo: Ramo; nota: number }[];
  realesReprobando: Set<string>;
  reprobadosActivos: Set<string>;
  repEfectivos: Set<string>;
  esSimulacion: boolean;
  esGuardado: boolean;
  impacto: ResumenImpactoCurso;
  onAlternar: (id: string) => void;
  onRestaurar: () => void;
  onVerSugerido: () => void;
}) {
  const ctx = useCtx();
  const irA = useUI((s) => s.irA);
  const situacionUDP = useMemo(() => situacionSemestreUDP(ctx), [ctx]);
  const causalesPorId = useMemo(() => {
    const m: Record<string, ("a" | "b" | "c")[]> = {};
    situacionUDP.ramos.forEach((r) => {
      if (r.causales.length) m[r.entrada.id] = r.causales;
    });
    return m;
  }, [situacionUDP]);

  if (enCurso.length === 0 && cerradosMal.length === 0) return null;

  const hayFallaActiva = repEfectivos.size > 0 || cerradosMal.length > 0 || esSimulacion;

  // Ramos cuya salvación individual reduce semestres de carrera o evita causal UDP.
  const salvadoresSemestre = enCurso.filter(
    (r) => repEfectivos.has(r.ramo.id) && (impacto.porRamo[r.ramo.id]?.semestresQueAhorraSalvarlo ?? 0) > 0 && r.rendimiento !== "perdido",
  );
  const enRiesgoCausal = enCurso.filter((r) => repEfectivos.has(r.ramo.id) && (causalesPorId[r.ramo.id]?.length ?? 0) > 0);

  const contenido = (
    <div className="space-y-3.5">
      {esGuardado && (repEfectivos.size > 0 || cerradosMal.length > 0) && (
        <Aviso tono="warn" icono={<TriangleAlert />}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Estás mirando tu plan guardado fijo. Para ver y simular la replanificación con tus ramos en curso, cambia al plan sugerido.</span>
            <Boton tamano="sm" variante="primario" onClick={onVerSugerido}>
              Ver plan replanificado
            </Boton>
          </div>
        </Aviso>
      )}

      {!esGuardado && impacto.practicasArrastradas.length > 0 && (
        <Aviso tono="danger" icono={<Briefcase />}>
          {impacto.practicasArrastradas.map(({ practica, por }) => (
            <p key={practica}>
              Al reprobar <strong>{listaNombres(ctx, por)}</strong>, también repruebas <strong>{nombreRamo(ctx, practica)}</strong> porque la estás cursando con deuda en paralelo. Ambas quedan reprogramadas.
            </p>
          ))}
        </Aviso>
      )}

      {!esGuardado && enRiesgoCausal.length > 0 && (
        <Aviso tono="danger" icono={<ShieldAlert />}>
          <p className="font-bold">Atención con el reglamento UDP</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {enRiesgoCausal.map((r) => (
              <li key={r.ramo.id}>
                Reprobar <strong>{nombreRamo(ctx, r.ramo.id)}</strong> te deja en <strong>{letrasCausal(causalesPorId[r.ramo.id])}</strong> de eliminación.
                {r.rendimiento === "reprobando" && r.calculo?.necesaria != null && (
                  <> Necesitas {fmtNota(arriba(r.calculo.necesaria, 1))} en lo que queda para salvarlo.</>
                )}
              </li>
            ))}
          </ul>
        </Aviso>
      )}

      {!esGuardado && repEfectivos.size > 0 && (
        <div className="rounded-2xl bg-surface-2 px-4 py-3 text-[13px] leading-relaxed">
          {impacto.atrasoSemestres > 0 ? (
            <>
              <p className="font-bold text-fg">
                Impacto en tu egreso: +{plural(impacto.atrasoSemestres, "semestre")}{" "}
                {impacto.ultimoTodoAprobado !== null && (
                  <span className="font-normal text-fg-2">
                    (aprobando todo este semestre terminarías el {fechaEgreso(ctx.st.semestreActual, impacto.ultimoTodoAprobado, ctx.st.congelaciones)})
                  </span>
                )}
              </p>
              {salvadoresSemestre.length > 0 ? (
                <p className="mt-1 text-fg-2">
                  <strong className="text-accent">Dónde enfocar tu esfuerzo:</strong> si logras salvar{" "}
                  {salvadoresSemestre.map((r, i) => (
                    <span key={r.ramo.id}>
                      {i > 0 && (i === salvadoresSemestre.length - 1 ? " o " : ", ")}
                      <strong>{nombreRamo(ctx, r.ramo.id)}</strong>
                      {r.calculo?.necesaria != null && ` (necesitas ${fmtNota(arriba(r.calculo.necesaria, 1))})`}
                    </span>
                  ))}
                  , te ahorras {plural(salvadoresSemestre[0] ? impacto.porRamo[salvadoresSemestre[0].ramo.id].semestresQueAhorraSalvarlo : 1, "semestre")} de atraso aunque repruebes el resto.
                </p>
              ) : repEfectivos.size >= 2 && enCurso.some((r) => repEfectivos.has(r.ramo.id) && r.rendimiento !== "perdido") ? (
                <p className="mt-1 text-fg-2">
                  Ambos ramos extienden tu ruta crítica o carga pendiente: para mantener tu fecha original de egreso necesitarías salvar más de uno este semestre.
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-fg-2">
              <strong className="text-ok">Tu fecha de egreso no se atrasa:</strong> tu malla tiene holgura de créditos y requisitos para retomar{" "}
              {repEfectivos.size === 1 ? "este ramo" : "estos ramos"} desde el próximo semestre sin sumar semestres extra.
            </p>
          )}
        </div>
      )}

      {cerradosMal.length > 0 && (
        <div className="space-y-1.5">
          {cerradosMal.map(({ ramo, nota }) => (
            <div key={ramo.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-danger-soft/60 px-3.5 py-2.5 text-[13px]">
              <div>
                <p className="font-bold text-fg">{nombreRamo(ctx, ramo.id)}</p>
                <p className="text-[12px] text-danger">Cerrado con {fmtNota(nota)} este semestre · ya reprogramado en tu plan</p>
              </div>
              <Insignia tono="danger">Reprobado</Insignia>
            </div>
          ))}
        </div>
      )}

      {enCurso.length > 0 && (
        <ul className="divide-y divide-line rounded-2xl bg-surface-2/60 px-3.5">
          {enCurso.map((r) => {
            const id = r.ramo.id;
            const estado = textoEstadoCurso(r);
            const arrastrada = impacto.practicasArrastradas.find((p) => p.practica === id);
            const marcadoReprobado = repEfectivos.has(id);
            const imp = impacto.porRamo[id];
            const causales = causalesPorId[id] ?? [];
            const cambiadoManual = reprobadosActivos.has(id) !== realesReprobando.has(id);

            return (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[13.5px] font-bold text-fg">{nombreRamo(ctx, id)}</span>
                    <span className="text-[12px] text-fg-3">· {r.ramo.creditos} cr</span>
                    {causales.length > 0 && <Insignia tono="danger">Riesgo {letrasCausal(causales)}</Insignia>}
                    {marcadoReprobado && (imp?.semestresQueAhorraSalvarlo ?? 0) > 0 && r.rendimiento !== "perdido" && (
                      <Insignia tono="acento">Prioridad: salvarlo ahorra +{imp.semestresQueAhorraSalvarlo} sem.</Insignia>
                    )}
                    {!marcadoReprobado && (imp?.semestresQueSumaReprobarlo ?? 0) > 0 && (
                      <Insignia tono="warn">Crítico: reprobarlo suma +{imp.semestresQueSumaReprobarlo} sem.</Insignia>
                    )}
                    {cambiadoManual && <Insignia tono="info">Simulado</Insignia>}
                  </div>
                  <p className={cx("text-[12px]", estado.tono === "danger" ? "font-semibold text-danger" : estado.tono === "ok" ? "text-ok" : "text-fg-3")}>
                    {estado.texto}
                    {arrastrada && ` · Cae arrastrada por ${listaNombres(ctx, arrastrada.por)}`}
                  </p>
                  {imp && imp.bloqueaDirectos.length > 0 && (
                    <p className="text-[11.5px] text-fg-3">
                      {marcadoReprobado ? "Deja en espera: " : "Desbloquea: "}
                      <span className="font-medium text-fg-2">{listaNombres(ctx, imp.bloqueaDirectos)}</span>
                    </p>
                  )}
                </div>

                {!esGuardado && (
                  <div role="group" aria-label={`Resultado proyectado de ${nombreRamo(ctx, id)}`} className="inline-flex shrink-0 rounded-full bg-surface p-1 shadow-soft">
                    <button
                      type="button"
                      aria-pressed={!marcadoReprobado}
                      disabled={!!arrastrada}
                      onClick={() => marcadoReprobado && onAlternar(id)}
                      className={cx(
                        "min-h-9 rounded-full px-3 text-[12px] font-bold transition-colors disabled:opacity-45",
                        !marcadoReprobado ? "bg-ok text-white" : "text-fg-2 hover:text-fg",
                      )}
                    >
                      Apruebo
                    </button>
                    <button
                      type="button"
                      aria-pressed={marcadoReprobado}
                      disabled={!!arrastrada}
                      onClick={() => !marcadoReprobado && onAlternar(id)}
                      className={cx(
                        "min-h-9 rounded-full px-3 text-[12px] font-bold transition-colors disabled:opacity-45",
                        marcadoReprobado ? "bg-danger text-white" : "text-fg-2 hover:text-fg",
                      )}
                    >
                      Repruebo
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-fg-3">
        <span>Cambia entre «Apruebo» y «Repruebo» para simular escenarios sin tocar tus notas reales.</span>
        <button type="button" onClick={() => irA("notas")} className="font-bold text-accent hover:underline">
          Ir a mis notas →
        </button>
      </div>
    </div>
  );

  if (!hayFallaActiva) {
    return (
      <details className="card group">
        <summary className="flex cursor-pointer list-none items-center gap-2.5 px-5 py-3.5 text-[13.5px] font-bold [&::-webkit-details-marker]:hidden">
          <FlaskConical aria-hidden="true" className="size-4 text-accent" />
          <span>
            Semestre {ctx.st.semestreActual} en curso ({plural(enCurso.length, "ramo")})
            <span className="font-normal text-fg-2"> · ¿Qué pasa en mi plan si repruebo alguno?</span>
          </span>
          <ChevronDown aria-hidden="true" className="ml-auto size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-5 pb-5">{contenido}</div>
      </details>
    );
  }

  return (
    <Tarjeta>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[12px] font-bold text-accent">
            {esSimulacion ? <FlaskConical className="size-3.5" /> : <Sparkles className="size-3.5" />}
            {esSimulacion ? `Simulando cierre del semestre ${ctx.st.semestreActual}` : `Tus ramos en curso · Semestre ${ctx.st.semestreActual}`}
          </p>
          <h2 className="mt-0.5 text-[17px] font-bold tracking-tight">
            {esSimulacion
              ? repEfectivos.size === 0
                ? "Escenario: apruebas todos tus ramos en curso"
                : `Escenario: repruebas ${plural(repEfectivos.size, "ramo")} en curso`
              : realesReprobando.size > 0
                ? `Hoy vas reprobando ${plural(realesReprobando.size, "ramo")}: tu plan ya los reprograma`
                : `Ramos reprobados este semestre reprogramados`}
          </h2>
        </div>
        {esSimulacion && (
          <Boton tamano="sm" variante="suave" icono={<RotateCcw className="size-3.5" />} onClick={onRestaurar}>
            Según mis notas reales
          </Boton>
        )}
      </div>
      {contenido}
    </Tarjeta>
  );
}

/** Un ramo del plan: nombre, créditos, insignias de replanificación/ruta crítica y avisos de práctica. */
function FilaRamo({
  ramo,
  sem,
  plan,
  editando,
  reprobadosOverride,
  replanificadosIds,
  fallosProyectados,
  criticaSet,
  pendientesSet,
  bloqueoGuardado,
  onMover,
}: {
  ramo: Ramo;
  sem: SemestrePlan;
  plan: Plan;
  editando: boolean;
  reprobadosOverride?: ReadonlySet<string>;
  replanificadosIds: ReadonlySet<string>;
  fallosProyectados: Record<string, number>;
  criticaSet: ReadonlySet<string>;
  pendientesSet: ReadonlySet<string>;
  bloqueoGuardado?: string[];
  onMover: (ramo: Ramo, origen: number, el: HTMLElement) => void;
}) {
  const ctx = useCtx();
  const esIntensivo = plan.modo === "cram" || plan.modo === "mega-cram";
  const deuda = ramo.reglaPractica ? deudaPracticaEnPlan(ctx, plan, sem, ramo, reprobadosOverride) : [];
  const sobrecupo = sem.tipo !== "verano" && (esIntensivo ? !!ramo.reglaPractica : esPracticaSobrecupo(ctx, ramo));
  const palancasRamo = (sem.palancas ?? []).filter((p) => p.ramoId === ramo.id);
  const movible = editando && sem.tipo === "futuro" && !esIntensivo;
  const esReplanificado = replanificadosIds.has(ramo.id);
  const fallos = fallosProyectados[ramo.id] ?? 0;
  const intento = fallos + 1;
  const esCritico = criticaSet.has(ramo.id);
  const abre = (ctx.cur.desbloquea[ramo.id] ?? []).filter(
    (h) => pendientesSet.has(h) && !(ctx.st.modoPractica === "quitar" && ctx.cur.map[h]?.reglaPractica),
  );

  return (
    <li className="flex items-center gap-3 py-2.5">
      <span aria-hidden="true" className="h-9 w-1 shrink-0 rounded-full" style={{ background: colorTipo(ctx.cur, ramo.tipo) }} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="flex items-center gap-1.5 text-[14px] leading-snug font-semibold">
            {nombreRamo(ctx, ramo.id)}
            {ramo.reglaPractica && <Briefcase aria-label="Práctica profesional" className="size-3.5 shrink-0 text-fg-3" />}
          </p>
          {palancasRamo.map((p, i) => (
            <Insignia key={`${p.tipo}-${i}`} tono={tonoPalanca(p.tipo)} title={p.tramite}>
              {p.etiqueta}
            </Insignia>
          ))}
          {esReplanificado && <Insignia tono="warn">Replanificado</Insignia>}
          {intento >= 3 ? (
            <Insignia tono="danger">{intento}.º intento · riesgo causal b</Insignia>
          ) : intento === 2 ? (
            <Insignia tono="neutro">2.º intento</Insignia>
          ) : null}
          {esCritico && <Insignia tono="acento">Ruta crítica</Insignia>}
          {bloqueoGuardado && <Insignia tono="danger">Bloqueado</Insignia>}
        </div>
        <p className="text-[12px] text-fg-3">
          {ramo.creditos} créditos
          {abre.length > 0 && (
            <span>
              {" · "}abre {abre.length === 1 ? nombreRamo(ctx, abre[0]) : `${abre.length} ramos`}
            </span>
          )}
          {sobrecupo && <span className="font-semibold text-warn"> · no cuenta en tu máximo (sobrecupo)</span>}
        </p>
        {palancasRamo.map((p, i) => (
          <p
            key={`det-${p.tipo}-${i}`}
            className={cx(
              "text-[12px] font-medium",
              p.tipo === "condicional" ? "text-danger" : p.tipo === "titulacion-paralelo" ? "text-accent" : "text-fg-2",
            )}
          >
            {p.detalle}
          </p>
        ))}
        {bloqueoGuardado && bloqueoGuardado.length > 0 && (
          <p className="text-[12px] font-semibold text-danger">
            Falta aprobar antes: {bloqueoGuardado.map((id) => nombreRamo(ctx, id)).join(", ")}.
          </p>
        )}
        {deuda.length > 0 && (
          <p className="text-[12px] font-semibold text-warn">
            Llegas debiendo {deuda.map((id) => nombreRamo(ctx, id)).join(", ")}
            {sem.tipo === "verano" ? ": apruébalo el semestre siguiente." : ". Si lo repruebas, repruebas la práctica."}
          </p>
        )}
      </div>
      {movible && (
        <Boton tamano="sm" variante="suave" icono={<MoveRight className="size-4" />} onClick={(e) => onMover(ramo, sem.numero, e.currentTarget)} aria-label={`Mover ${nombreRamo(ctx, ramo.id)} a otro semestre`}>
          Mover
        </Boton>
      )}
    </li>
  );
}

interface ContextoListaRamos {
  plan: Plan;
  editando: boolean;
  reprobadosOverride?: ReadonlySet<string>;
  replanificadosIds: ReadonlySet<string>;
  fallosProyectados: Record<string, number>;
  criticaSet: ReadonlySet<string>;
  pendientesSet: ReadonlySet<string>;
  bloqueadosMap: Map<string, string[]>;
  onMover: (ramo: Ramo, origen: number, el: HTMLElement) => void;
}

function ListaRamos({ sem, info }: { sem: SemestrePlan; info: ContextoListaRamos }) {
  return (
    <ul className="divide-y divide-line">
      {sem.ramos.map((r) => (
        <FilaRamo
          key={r.id}
          ramo={r}
          sem={sem}
          plan={info.plan}
          editando={info.editando}
          reprobadosOverride={info.reprobadosOverride}
          replanificadosIds={info.replanificadosIds}
          fallosProyectados={info.fallosProyectados}
          criticaSet={info.criticaSet}
          pendientesSet={info.pendientesSet}
          bloqueoGuardado={info.bloqueadosMap.get(`${sem.numero}:${r.id}`)}
          onMover={info.onMover}
        />
      ))}
    </ul>
  );
}

/** Créditos del semestre y, si hay congelaciones, a qué mitad del año corresponde. */
function DetalleSemestre({ sem, plan }: { sem: SemestrePlan; plan?: Plan }) {
  const ctx = useCtx();
  const esIntensivo = plan?.modo === "cram" || plan?.modo === "mega-cram";
  const sobre =
    sem.tipo === "verano"
      ? 0
      : esIntensivo
        ? sem.ramos.reduce((s, r) => s + (r.reglaPractica ? r.creditos : 0), 0)
        : creditosSobrecupo(ctx, sem.ramos);
  return (
    <>
      {sem.creditos} créditos{sobre > 0 && ` + ${sobre} en sobrecupo`} · {plural(sem.ramos.length, "ramo")}
      {ctx.st.congelaciones.length > 0 && sem.tipo === "futuro" && ` · ${nombrePeriodoCalendario(sem.numero, ctx.st.congelaciones)}`}
    </>
  );
}

/** Un semestre de la línea de tiempo: cerrado muestra un adelanto; abierto, todos sus ramos. */
function SemestreLinea({
  sem,
  info,
  abiertoForzado,
  verano,
}: {
  sem: SemestrePlan;
  info: ContextoListaRamos;
  abiertoForzado: boolean;
  verano: string;
}) {
  const ctx = useCtx();
  const nombres = sem.ramos.map((r) => nombreRamo(ctx, r.id));
  const adelanto = nombres.slice(0, 3).join(", ") + (nombres.length > 3 ? ` y ${nombres.length - 3} más` : "");
  const tieneReplanificado = sem.ramos.some((r) => info.replanificadosIds.has(r.id));
  const tieneBloqueo = sem.ramos.some((r) => info.bloqueadosMap.has(`${sem.numero}:${r.id}`));
  return (
    <li className="relative pl-7">
      <span
        aria-hidden="true"
        className={cx(
          "absolute top-4 left-0 size-3 rounded-full border-2",
          tieneBloqueo ? "border-danger bg-danger-soft" : sem.tipo === "overflow" ? "border-warn bg-warn-soft" : sem.tipo === "verano" ? "border-warn bg-surface" : "border-accent bg-surface",
        )}
      />
      <details open={info.editando || abiertoForzado || tieneBloqueo || undefined} className="group rounded-2xl transition-colors open:bg-surface-2">
        <summary className="flex cursor-pointer list-none items-start gap-3 rounded-2xl px-3 py-2.5 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <h3 className="flex flex-wrap items-center gap-1.5 text-[14px] font-bold">
              {sem.tipo === "verano" && <Sun aria-hidden="true" className="size-4 text-warn" />}
              {sem.tipo === "overflow" && <TriangleAlert aria-hidden="true" className="size-4 text-warn" />}
              {etiquetaSemestre(sem, verano)}
              <span className="font-normal text-fg-3">
                · <DetalleSemestre sem={sem} plan={info.plan} />
              </span>
              {(sem.palancas ?? []).map((p, idx) => (
                <Insignia key={`${p.tipo}-${idx}`} tono={tonoPalanca(p.tipo)} title={p.tramite}>
                  {p.etiqueta}
                </Insignia>
              ))}
              {tieneReplanificado && <Insignia tono="warn">Incluye replanificado</Insignia>}
              {tieneBloqueo && <Insignia tono="danger">Con requisito pendiente</Insignia>}
            </h3>
            <p className="truncate text-[12.5px] text-fg-2 group-open:hidden">{adelanto}</p>
          </div>
          <ChevronDown aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-3 pb-2">
          {sem.tipo === "overflow" && <p className="pb-1 text-[12.5px] text-warn">Estos ramos no caben con tu máximo de créditos. Súbelo o revisa tu malla.</p>}
          <ListaRamos sem={sem} info={info} />
        </div>
      </details>
    </li>
  );
}

function AvisoAuditoriaGuardado({
  auditoria,
  onVerSugerido,
}: {
  auditoria: AuditoriaPlanGuardado;
  onVerSugerido: () => void;
}) {
  const ctx = useCtx();
  if (auditoria.valido) return null;
  const razones: string[] = [];
  if (auditoria.semestreDesactualizado && ctx.st.planFijado) {
    razones.push(`lo guardaste cuando ibas en el semestre ${ctx.st.planFijado.semestreBase}`);
  }
  if (auditoria.faltantes.length > 0) {
    razones.push(`no incluye ${listaNombres(ctx, auditoria.faltantes)} (pendiente o reprobando hoy)`);
  }
  if (auditoria.bloqueados.length > 0) {
    razones.push(
      `deja sin requisitos a ${listaNombres(
        ctx,
        [...new Set(auditoria.bloqueados.map((b) => b.id))],
      )}`,
    );
  }
  if (auditoria.yaAprobados.length > 0) {
    razones.push(`todavía lista ramos que ya aprobaste (${listaNombres(ctx, auditoria.yaAprobados)})`);
  }
  return (
    <Aviso tono={auditoria.faltantes.length > 0 || auditoria.bloqueados.length > 0 ? "danger" : "warn"} icono={<TriangleAlert />}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          <strong>Tu plan guardado quedó desactualizado:</strong> {razones.join("; ")}. Revisa la nueva propuesta replanificada y guárdala si te acomoda.
        </p>
        <Boton tamano="sm" variante="primario" onClick={onVerSugerido}>
          Ver plan replanificado
        </Boton>
      </div>
    </Aviso>
  );
}

export function Planificacion() {
  const ctx = useCtx();
  const mutar = useApp((s) => s.mutar);
  const irA = useUI((s) => s.irA);

  const enCurso = useMemo(() => ramosEnCursoDetalle(ctx), [ctx]);
  const cerradosMal = useMemo(() => cerradosReprobadosActual(ctx), [ctx]);
  const realesReprobando = useMemo(() => idsReprobandoCurso(ctx), [ctx]);

  // Simulación interactiva de aprobación/reprobación del semestre en curso (null = sigue tus notas reales).
  const [simulados, setSimulados] = useState<Set<string> | null>(null);
  // Si ya no existe en cursando alguno de los simulados, límpialo suavemente.
  const reprobadosActivos = useMemo(() => {
    if (!simulados) return realesReprobando;
    const cursandoIds = new Set(enCurso.map((r) => r.ramo.id));
    return new Set([...simulados].filter((id) => cursandoIds.has(id)));
  }, [simulados, realesReprobando, enCurso]);
  const esSimulacion = simulados !== null && !setsIguales(reprobadosActivos, realesReprobando);
  const overrideActivo = esSimulacion ? reprobadosActivos : undefined;

  const { planes, guardado, auditoriaGuardado, actualizarPlan, restaurar, editado } = usePlanes(overrideActivo);
  const [modoEstado, setModoEstado] = useState<ModoPlan>(modoRecordado);
  const [viendoEstado, setViendoEstado] = useState<Viendo>(viendoRecordado ?? (guardado ? "guardado" : 0));
  const [editando, setEditando] = useState(false);
  const [expandirTodos, setExpandirTodos] = useState(false);
  const [mover, setMover] = useState<{ ramo: Ramo; origen: number } | null>(null);
  const anclaMover = useRef<HTMLElement | null>(null);

  const planNormalBase = planes[0] ?? null;
  const baseNormalSem = planNormalBase?.semestresRestantes;
  const planCram = useMemo(() => generarPlanCram(ctx, overrideActivo, baseNormalSem), [ctx, overrideActivo, baseNormalSem]);
  const planMega = useMemo(() => generarPlanMegaCram(ctx, overrideActivo, baseNormalSem), [ctx, overrideActivo, baseNormalSem]);

  const cambiarModo = (m: ModoPlan) => {
    modoRecordado = m;
    setModoEstado(m);
    setEditando(false);
    setMover(null);
  };

  const pendientesSet = useMemo(() => idsPendientes(ctx, overrideActivo), [ctx, overrideActivo]);
  const critica = useMemo(() => rutaCritica(ctx.cur, pendientesSet), [ctx.cur, pendientesSet]);
  const criticaSet = useMemo(() => new Set(critica), [critica]);
  const repEfectivos = useMemo(() => reprobadosEfectivosCurso(ctx, overrideActivo), [ctx, overrideActivo]);
  const replanificadosIds = useMemo(
    () => new Set([...repEfectivos, ...cerradosMal.map((c) => c.ramo.id)]),
    [repEfectivos, cerradosMal],
  );
  const fallosProyectados = useMemo(() => intentosFallidosProyectados(ctx, overrideActivo), [ctx, overrideActivo]);
  const impacto = useMemo(() => analizarImpactoCurso(ctx, overrideActivo), [ctx, overrideActivo]);

  const practicas = ctx.cur.ramos.filter((r) => r.reglaPractica);
  const max = maxCreditos(ctx);
  const verano = ctx.cur.malla.periodoVerano ?? "Semestre de verano";

  // Si el plan que se miraba ya no existe (se quitó el guardado o hay menos opciones), vuelve al sugerido.
  const viendo: Viendo = viendoEstado === "guardado" ? (guardado ? "guardado" : 0) : viendoEstado < planes.length ? viendoEstado : guardado && planes.length === 0 ? "guardado" : 0;
  const ver = (v: Viendo) => {
    viendoRecordado = v;
    setViendoEstado(v);
    setEditando(false);
    setMover(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const planNormalActivo = viendo === "guardado" ? guardado : planes[viendo];
  const esIntensivo = modoEstado !== "normal";
  const plan = modoEstado === "cram" ? planCram : modoEstado === "mega-cram" ? planMega : planNormalActivo;
  useEffect(() => {
    if (viendo === viendoEstado) return;
    viendoRecordado = viendo;
    setViendoEstado(viendo);
    setEditando(false);
  }, [viendo, viendoEstado]);
  useEffect(() => setMover(null), [plan]);

  const esGuardado = !esIntensivo && viendo === "guardado";
  const topeActivo = plan?.topeCreditos ?? max;
  const setMax = (v: number) => mutar(null, ({ st }) => (st.maxCreditos = Math.max(5, Math.min(ctx.cur.maxCreditosSemestre, v))));

  const alternarCurso = (id: string) => {
    const proximo = new Set(reprobadosActivos);
    if (proximo.has(id)) proximo.delete(id);
    else proximo.add(id);
    setSimulados(setsIguales(proximo, realesReprobando) ? null : proximo);
    if (esGuardado) ver(0);
  };

  const bloqueadosMap = useMemo(() => {
    const m = new Map<string, string[]>();
    if (esGuardado && auditoriaGuardado) {
      auditoriaGuardado.bloqueados.forEach((b) => m.set(`${b.semestre}:${b.id}`, b.faltan));
    }
    return m;
  }, [esGuardado, auditoriaGuardado]);

  if (!plan) {
    return (
      <div className="space-y-5">
        <PanelRamosEnCurso
          enCurso={enCurso}
          cerradosMal={cerradosMal}
          realesReprobando={realesReprobando}
          reprobadosActivos={reprobadosActivos}
          repEfectivos={repEfectivos}
          esSimulacion={esSimulacion}
          esGuardado={false}
          impacto={impacto}
          onAlternar={alternarCurso}
          onRestaurar={() => setSimulados(null)}
          onVerSugerido={() => ver(0)}
        />
        <Tarjeta className="flex flex-col items-center gap-2 py-10 text-center">
          <Flag className="size-7 text-ok" />
          <h2 className="text-[17px] font-bold">No te quedan ramos por planificar</h2>
          <p className="text-[13.5px] text-fg-2">
            {enCurso.length > 0
              ? "Con tus ramos en curso completas la malla. Si quieres probar qué pasaría al reprobar alguno, usa el simulador de arriba."
              : "Completaste tu malla. Si algo no cuadra, revísalo en Mi malla."}
          </p>
        </Tarjeta>
      </div>
    );
  }

  const { n: restantes, ultimo } = restantesDe(plan);
  const futuros = plan.semestres.filter((s) => s.tipo !== "cursando");
  // Lo que «no cabe» nunca se presenta como algo para inscribir.
  const proximo = futuros.find((s) => s.tipo !== "overflow");
  const despues = futuros.filter((s) => s !== proximo);
  const yaGuardado = !esGuardado && !esIntensivo && planCoincide(plan, ctx.st.planFijado);
  const hayOverflow = plan.semestres.some((s) => s.tipo === "overflow");
  const nombrePlan = esIntensivo
    ? plan.etiqueta
    : esGuardado
      ? "Tu plan guardado"
      : viendo === 0
        ? `Plan sugerido · ${plan.etiqueta}`
        : `Otra opción · ${plan.etiqueta}`;

  const aplicar = (ramoId: string, origen: number, destino: number) => {
    if (esGuardado || esIntensivo || typeof viendo !== "number") return;
    if (puedeMoverRamo(ctx, plan, ramoId, origen, destino, overrideActivo)) {
      actualizarPlan(viendo, moverRamo(ctx, plan, ramoId, origen, destino, overrideActivo));
      toast(`${nombreRamo(ctx, ramoId)} pasó al semestre ${destino}`);
    } else toast(motivoBloqueoMovimiento(ctx, plan, ramoId, origen, destino, overrideActivo) ?? "No se puede mover ahí.", "error");
  };
  const abrirMover = (ramo: Ramo, origen: number, el: HTMLElement) => {
    anclaMover.current = el;
    setMover({ ramo, origen });
  };

  const semestresFuturosPlan = plan.semestres.filter((s) => s.tipo === "futuro" && s.numero !== mover?.origen);
  const destinos = mover
    ? semestresFuturosPlan.filter((s) => puedeMoverRamo(ctx, plan, mover.ramo.id, mover.origen, s.numero, overrideActivo))
    : [];
  const numSemNuevo = mover ? nuevoSemestreNumero(plan) : null;
  const puedeAbrirSemNuevo =
    !!mover && numSemNuevo !== null && puedeMoverRamo(ctx, plan, mover.ramo.id, mover.origen, numSemNuevo, overrideActivo);
  const bloqueadosAlMover = mover
    ? semestresFuturosPlan
        .filter((s) => !puedeMoverRamo(ctx, plan, mover.ramo.id, mover.origen, s.numero, overrideActivo))
        .slice(0, 3)
        .map((s) => ({ numero: s.numero, motivo: motivoBloqueoMovimiento(ctx, plan, mover.ramo.id, mover.origen, s.numero, overrideActivo) }))
    : [];

  const infoLista: ContextoListaRamos = {
    plan,
    editando,
    reprobadosOverride: overrideActivo,
    replanificadosIds: esGuardado ? new Set() : replanificadosIds,
    fallosProyectados,
    criticaSet,
    pendientesSet,
    bloqueadosMap,
    onMover: abrirMover,
  };

  // Otras formas de ordenar los ramos, distintas de la que se está mirando.
  const otras: { v: Viendo; titulo: string; detalle: string; fin: number | null; credProm: number; credMax: number }[] = [
    ...(guardado && !esGuardado
      ? [
          {
            v: "guardado" as Viendo,
            titulo: `Tu plan guardado${auditoriaGuardado && !auditoriaGuardado.valido ? " (desactualizado)" : ""}`,
            detalle: `El que guardaste el ${new Date(ctx.st.planFijado!.fecha).toLocaleDateString("es-CL", { day: "numeric", month: "long" })}.`,
            fin: restantesDe(guardado).ultimo,
            credProm: guardado.creditosPorSemestre,
            credMax: guardado.creditosMaximos,
          },
        ]
      : []),
    ...planes
      .map((p, i) => ({
        v: i as Viendo,
        titulo: i === 0 ? `Plan sugerido · ${p.etiqueta}` : p.etiqueta,
        detalle: p.descripcion,
        fin: restantesDe(p).ultimo,
        credProm: p.creditosPorSemestre,
        credMax: p.creditosMaximos,
      }))
      .filter((o) => o.v !== viendo),
  ];

  const cierreVerano: CierrePracticaVerano = ctx.st.cierrePracticaVerano ?? "antes_febrero";
  const tienePracticaVeranoPlan =
    ctx.st.modoPractica === "verano" ||
    esIntensivo ||
    plan.semestres.some((s) => s.tipo === "verano" && s.ramos.some((r) => r.id === "CIT-4000"));
  const mostrarPreguntaCierreVerano =
    !!ctx.cur.map["CIT-2206"] &&
    pendientesSet.has("CIT-2206") &&
    (pendientesSet.has("CIT-4000") || plan.semestres.some((s) => s.tipo === "verano" && s.ramos.some((r) => r.id === "CIT-4000"))) &&
    tienePracticaVeranoPlan;
  const setCierreVerano = (v: CierrePracticaVerano) =>
    mutar("Término de práctica de verano", ({ st }) => (st.cierrePracticaVerano = v));

  const boton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-[13.5px] font-bold transition-colors";
  const ahorrados = plan.semestresAhorrados ?? 0;
  return (
    <div className="space-y-5">
      {/* 0. Selector de modo: Normal, Full Cram y MEGA CRAM. */}
      <SelectorModoPlan
        modo={modoEstado}
        onCambiar={cambiarModo}
        planNormal={planNormalBase}
        planCram={planCram}
        planMega={planMega}
      />

      {/* 1. La respuesta: cuándo terminas y con cuántos créditos por semestre. */}
      <section aria-labelledby="plan-titulo" className="hero relative overflow-clip rounded-[1.75rem] p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.16] px-3 py-1.5 text-[12px] font-bold">
            {modoEstado === "mega-cram" ? (
              <Flame aria-hidden="true" className="size-3.5" />
            ) : modoEstado === "cram" ? (
              <Zap aria-hidden="true" className="size-3.5" />
            ) : esGuardado ? (
              <BookmarkCheck aria-hidden="true" className="size-3.5" />
            ) : (
              <Flag aria-hidden="true" className="size-3.5" />
            )}{" "}
            {nombrePlan}
          </span>
          {esIntensivo && ahorrados > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-extrabold text-[#3a28c4]">
              Ahorra {plural(ahorrados, "semestre")} vs Normal
            </span>
          )}
          {!esGuardado && esSimulacion && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.22] px-3 py-1.5 text-[12px] font-bold">
              <FlaskConical aria-hidden="true" className="size-3.5" /> Escenario simulado
            </span>
          )}
          {!esGuardado && !esSimulacion && replanificadosIds.size > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.22] px-3 py-1.5 text-[12px] font-bold">
              <Sparkles aria-hidden="true" className="size-3.5" /> Replanifica {plural(replanificadosIds.size, "ramo")} de este semestre
            </span>
          )}
        </div>
        <h2 id="plan-titulo" aria-live="polite" className="mt-3 text-[22px] leading-[1.15] font-extrabold tracking-[-0.03em] break-words text-balance sm:text-[30px]">
          {ultimo !== null ? <>Terminas la carrera el {fechaEgreso(ctx.st.semestreActual, ultimo, ctx.st.congelaciones)}</> : "No te quedan ramos por planificar"}
        </h2>
        <p className="mt-1.5 max-w-2xl text-[14.5px] font-medium text-white/85">
          Te {restantes === 1 ? "queda" : "quedan"} {plural(restantes, "semestre")}, tomando unos {plan.creditosPorSemestre} créditos por semestre (máx. {plan.creditosMaximos} cr).
          {!esGuardado && plan.descripcion && ` ${plan.descripcion}`}
        </p>
        {!esGuardado && !esIntensivo && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px] font-semibold">
            <span id="plan-max">Máximo de créditos por semestre</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.14] p-1" role="group" aria-labelledby="plan-max">
              <button type="button" aria-label="Menos créditos" className="grid size-8 place-items-center rounded-full hover:bg-white/20" onClick={() => setMax(max - 1)}>
                <Minus className="size-4" />
              </button>
              <span aria-live="polite" className="w-8 text-center text-[16px] font-extrabold tabular">{max}</span>
              <button type="button" aria-label="Más créditos" className="grid size-8 place-items-center rounded-full hover:bg-white/20 disabled:opacity-40" disabled={max >= ctx.cur.maxCreditosSemestre} onClick={() => setMax(max + 1)}>
                <Plus className="size-4" />
              </button>
            </span>
            <span className="text-white/70">tope de tu carrera: {ctx.cur.maxCreditosSemestre}</span>
          </div>
        )}
        {esIntensivo && (
          <p className="mt-3 text-[12.5px] font-semibold text-white/85">
            {modoEstado === "mega-cram"
              ? `Tope con sobrecarga reglamentaria: hasta ${topeActivo} cr/sem (Art. 16 Regl. Pregrado UDP · requiere solicitud a Dirección de Escuela).`
              : `Tope reglamentario estándar: hasta ${topeActivo} cr/sem (Art. 16 Regl. Pregrado UDP · sin sobrecarga ni levantamientos).`}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {!esGuardado &&
            !esIntensivo &&
            (yaGuardado ? (
              <span className={cx(boton, "bg-white/[0.16]")}>
                <Check className="size-4" /> Es tu plan guardado
              </span>
            ) : (
              <button
                type="button"
                className={cx(boton, "bg-white text-[#3a28c4] shadow-[0_6px_20px_-6px_rgb(0_0_0/0.35)] hover:-translate-y-px")}
                onClick={() => {
                  mutar("Guardar plan", (c) => (c.st.planFijado = guardarPlan(c, plan)));
                  ver("guardado");
                  toast("Plan guardado. Lo verás aquí y en Inicio.");
                }}
              >
                <Bookmark className="size-4" /> Guardar este plan
              </button>
            ))}
          {!esGuardado && !esIntensivo && (
            <button
              type="button"
              aria-pressed={editando}
              className={cx(boton, editando ? "bg-white text-[#3a28c4]" : "bg-white/[0.16] hover:bg-white/25")}
              onClick={() => {
                setMover(null);
                setEditando((v) => !v);
              }}
            >
              {editando ? <Check className="size-4" /> : <PenLine className="size-4" />} {editando ? "Listo" : "Cambiar ramos de semestre"}
            </button>
          )}
          {!esGuardado && !esIntensivo && typeof viendo === "number" && editado(viendo) && (
            <button type="button" className={cx(boton, "bg-white/[0.16] hover:bg-white/25")} onClick={() => restaurar(viendo)}>
              <RotateCcw className="size-4" /> Deshacer mis cambios
            </button>
          )}
          {esIntensivo && (
            <button type="button" className={cx(boton, "bg-white/[0.16] hover:bg-white/25")} onClick={() => cambiarModo("normal")}>
              <Flag className="size-4" /> Volver a plan Normal
            </button>
          )}
          {esGuardado && planes.length > 0 && auditoriaGuardado && !auditoriaGuardado.valido && (
            <button type="button" className={cx(boton, "bg-white text-[#3a28c4] shadow-[0_6px_20px_-6px_rgb(0_0_0/0.35)]")} onClick={() => ver(0)}>
              <Sparkles className="size-4" /> Ver plan replanificado
            </button>
          )}
          {esGuardado && (
            <button
              type="button"
              className={cx(boton, "bg-white/[0.16] hover:bg-white/25")}
              onClick={async () => {
                if (await confirmar({ titulo: "Dejar de usar tu plan guardado", mensaje: "Volverás a ver el plan sugerido. Puedes guardar otro cuando quieras.", aceptar: "Dejar de usarlo" }))
                  mutar("Quitar plan guardado", ({ st }) => (st.planFijado = null));
              }}
            >
              Dejar de usarlo
            </button>
          )}
          <button
            type="button"
            className={cx(boton, "bg-white/[0.16] hover:bg-white/25")}
            onClick={() => exportarPlan(plan, esGuardado ? "Mi plan de semestres" : "Planificación de semestres", ctx.cur.malla.carrera, verano, (id) => nombreRamo(ctx, id), (id) => siglaRamo(ctx, id))}
          >
            <FileDown className="size-4" /> PDF
          </button>
          <TutorialGuia
            id="planificacion"
            titulo="Cómo usar tu plan de carrera"
            etiquetaBoton="Ver guía"
            pasos={PASOS_PLANIFICACION}
            className="!min-h-11 !bg-white/[0.16] !px-4 !text-[13.5px] !font-bold !text-white hover:!bg-white/25"
          />
        </div>
      </section>

      {esGuardado && auditoriaGuardado && <AvisoAuditoriaGuardado auditoria={auditoriaGuardado} onVerSugerido={() => ver(0)} />}
      {hayOverflow && (
        <Aviso tono="warn" icono={<TriangleAlert />}>
          Algunos ramos no caben con tu máximo de créditos actual. Súbelo o revisa tu malla; los verás al final como «Por definir».
        </Aviso>
      )}
      {editando && (
        <Aviso tono="acento" icono={<PenLine />}>
          Toca <strong>Mover</strong> en un ramo para pasarlo a otro semestre (o abrir uno nuevo al final). Solo se habilitan destinos donde cumple requisitos y cabe en tus créditos.
        </Aviso>
      )}

      {mostrarPreguntaCierreVerano && (
        <Tarjeta className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[13.5px] font-bold text-fg">
                <Sun aria-hidden="true" className="size-4 shrink-0 text-warn" />
                ¿Cuándo terminas la práctica de verano?
              </p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-2">
                {cierreVerano === "antes_febrero" ? (
                  <>
                    Terminar <strong>dentro de febrero</strong> (informe enviado a más tardar el <strong>1 de marzo</strong> y práctica aprobada, sin deuda) habilita <strong>{nombreRamo(ctx, "CIT-2206")}</strong> (CIT-2206) en el semestre inmediatamente siguiente.{" "}
                    <strong>No aplica con Práctica I condicional.</strong>
                  </>
                ) : (
                  <>
                    Terminar <strong>después de febrero</strong> (sin informe al 1 de marzo) desplaza <strong>{nombreRamo(ctx, "CIT-2206")}</strong> (CIT-2206) al semestre posterior.{" "}
                    <strong>Tampoco se puede tomar con Práctica I condicional.</strong>
                  </>
                )}
              </p>
              <p className="mt-1 text-[11px] text-fg-3">
                Referencia basada en comunicado Prácticas EIT 2025-2 (confirma las fechas vigentes con la Escuela).
              </p>
            </div>
            <div
              role="group"
              aria-label="¿Cuándo terminas la práctica de verano?"
              className="inline-flex max-w-full shrink-0 flex-wrap gap-1 rounded-2xl bg-surface-2 p-1 sm:rounded-full"
            >
              <button
                type="button"
                aria-pressed={cierreVerano === "antes_febrero"}
                onClick={() => setCierreVerano("antes_febrero")}
                className={cx(
                  "min-h-9 rounded-full px-3.5 text-[12.5px] font-bold transition-colors",
                  cierreVerano === "antes_febrero" ? "bg-accent text-accent-fg shadow-soft" : "text-fg-2 hover:text-fg",
                )}
              >
                Dentro de febrero (informe ≤ 1 mar)
              </button>
              <button
                type="button"
                aria-pressed={cierreVerano === "febrero_o_despues"}
                onClick={() => setCierreVerano("febrero_o_despues")}
                className={cx(
                  "min-h-9 rounded-full px-3.5 text-[12.5px] font-bold transition-colors",
                  cierreVerano === "febrero_o_despues" ? "bg-warn text-white shadow-soft" : "text-fg-2 hover:text-fg",
                )}
              >
                Después de febrero
              </button>
            </div>
          </div>
        </Tarjeta>
      )}

      {esIntensivo && <ResumenPalancas plan={plan} />}

      {/* 1.5. Estado en vivo y simulador de los ramos en curso. */}
      <PanelRamosEnCurso
        enCurso={enCurso}
        cerradosMal={cerradosMal}
        realesReprobando={realesReprobando}
        reprobadosActivos={reprobadosActivos}
        repEfectivos={repEfectivos}
        esSimulacion={esSimulacion}
        esGuardado={esGuardado}
        impacto={impacto}
        onAlternar={alternarCurso}
        onRestaurar={() => setSimulados(null)}
        onVerSugerido={() => ver(0)}
      />

      {/* 2. Lo que hay que hacer ahora: qué inscribir el próximo semestre. */}
      {proximo && (
        <Tarjeta>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-semibold text-fg-2">Tu próximo semestre · {etiquetaSemestre(proximo, verano)}</p>
              <h2 className="mt-0.5 flex flex-wrap items-center gap-1.5 break-words text-[17px] font-bold tracking-tight sm:text-[18px]">
                <span>
                  Inscribe {plural(proximo.ramos.length, "ramo")} <span className="font-semibold text-fg-3">· <DetalleSemestre sem={proximo} plan={plan} /></span>
                </span>
                {(proximo.palancas ?? []).map((p, idx) => (
                  <Insignia key={`${p.tipo}-${idx}`} tono={tonoPalanca(p.tipo)} title={p.tramite}>
                    {p.etiqueta}
                  </Insignia>
                ))}
              </h2>
            </div>
            {proximo.tipo === "futuro" && (
              <div className="w-28 shrink-0" aria-hidden="true">
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className={cx("h-full rounded-full", proximo.creditos > ctx.cur.maxCreditosSemestre ? "bg-danger" : "bg-accent")}
                    style={{ width: `${Math.min(100, Math.round((proximo.creditos / topeActivo) * 100))}%` }}
                  />
                </div>
                <p className="mt-1 text-right text-[11px] font-semibold text-fg-3 tabular">{proximo.creditos} / {topeActivo} cr</p>
              </div>
            )}
          </div>
          <div className="mt-2">
            <ListaRamos sem={proximo} info={infoLista} />
          </div>
        </Tarjeta>
      )}

      {/* 3. El resto de la carrera, en orden. */}
      {despues.length > 0 && (
        <section aria-labelledby="plan-despues">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
            <h2 id="plan-despues" className="text-[17px] font-bold tracking-tight">
              Después <span className="text-[13px] font-semibold text-fg-3">· {plural(despues.length, "periodo")} más</span>
            </h2>
            {!editando && despues.length > 1 && (
              <button
                type="button"
                aria-pressed={expandirTodos}
                onClick={() => setExpandirTodos((v) => !v)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold text-accent hover:bg-accent-soft"
              >
                {expandirTodos ? <ChevronsDownUp aria-hidden="true" className="size-3.5" /> : <ChevronsUpDown aria-hidden="true" className="size-3.5" />}
                {expandirTodos ? "Plegar semestres" : "Ver todos los ramos"}
              </button>
            )}
          </div>
          <ol className="card relative space-y-1 p-3 before:absolute before:top-8 before:bottom-8 before:left-[1.05rem] before:w-0.5 before:bg-line sm:p-4 sm:before:left-[1.3rem]">
            {despues.map((s) => (
              <SemestreLinea key={`${s.tipo}-${s.numero}`} sem={s} info={infoLista} abiertoForzado={expandirTodos} verano={verano} />
            ))}
          </ol>
        </section>
      )}

      {editando && plan.intercambios.length > 0 && (
        <section aria-labelledby="plan-cambios" className="card p-4">
          <h2 id="plan-cambios" className="flex items-center gap-2 text-[15px] font-bold">
            <ArrowLeftRight aria-hidden="true" className="size-4 text-accent" /> Cambios que no alargan tu carrera
          </h2>
          <p className="mt-0.5 text-[12.5px] text-fg-2">Intercambia dos ramos de semestre con un toque.</p>
          <div className="mt-3 grid gap-1.5 md:grid-cols-2">
            {plan.intercambios.slice(0, 6).map((sw) => (
              <button
                key={sw.ramo1 + sw.ramo2}
                type="button"
                onClick={() => {
                  actualizarPlan(viendo as number, intercambiar(ctx, plan, sw, overrideActivo));
                  toast(`${nombreRamo(ctx, sw.ramo1)} y ${nombreRamo(ctx, sw.ramo2)} cambiaron de semestre`);
                }}
                className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-left text-[12.5px] transition-colors hover:bg-accent-soft"
              >
                <span className="min-w-0 flex-1 break-words font-semibold">
                  {nombreRamo(ctx, sw.ramo1)} <span className="font-normal text-fg-3">(sem. {sw.sem1})</span>
                </span>
                <ArrowLeftRight aria-hidden="true" className="size-3.5 shrink-0 text-fg-3" />
                <span className="min-w-0 flex-1 break-words text-right font-semibold">
                  {nombreRamo(ctx, sw.ramo2)} <span className="font-normal text-fg-3">(sem. {sw.sem2})</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 4. Otras formas de ordenar los ramos. */}
      {!esIntensivo && otras.length > 0 && (
        <section aria-labelledby="plan-otras">
          <h2 id="plan-otras" className="mb-2 px-1 text-[17px] font-bold tracking-tight">Otras formas de ordenar tus ramos</h2>
          <ul className="card divide-y divide-line">
            {otras.map((o) => (
              <li key={String(o.v)} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">{o.titulo}</p>
                  <p className="text-[12.5px] text-fg-2">
                    {o.detalle}
                    {o.credProm > 0 && <> Promedio {o.credProm} cr/sem (máx. {o.credMax} cr).</>}
                    {o.fin !== null && <> Terminas el {fechaEgreso(ctx.st.semestreActual, o.fin, ctx.st.congelaciones)}.</>}
                  </p>
                </div>
                <Boton tamano="sm" variante="suave" icono={<ArrowRight className="size-4" />} onClick={() => ver(o.v)}>
                  Ver
                </Boton>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 5. Lo avanzado, plegado. */}
      <details className="card group">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3.5 text-[14px] font-bold [&::-webkit-details-marker]:hidden">
          <Settings2 aria-hidden="true" className="size-4 text-fg-3" /> Más opciones
          <ChevronDown aria-hidden="true" className="ml-auto size-4 text-fg-3 transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-4 px-4 pb-4">
          {practicas.length > 0 && (
            <div className="max-w-sm">
              <label className="label" htmlFor="modo-practica">
                <Briefcase className="mr-1 inline size-3.5" /> ¿Cuándo hacer la práctica profesional?
              </label>
              <select id="modo-practica" className="input" value={ctx.st.modoPractica} onChange={(e) => mutar("Modo de práctica", ({ st }) => (st.modoPractica = e.target.value as ModoPractica))}>
                <option value="carga">Dentro de los créditos del semestre</option>
                <option value="sobrecupo">Aparte, sin contar en el máximo (sobrecupo)</option>
                <option value="verano">En {verano.toLowerCase()}</option>
                <option value="quitar">No planificarla</option>
              </select>
            </div>
          )}
          {critica.length > 1 && (
            <div className="rounded-2xl bg-surface-2 p-3.5">
              <p className="flex items-center gap-2 text-[13px] font-bold">
                <Route aria-hidden="true" className="size-4 text-danger" /> Ruta crítica: necesitas al menos {plural(critica.length, "semestre")} más
              </p>
              <p className="mt-0.5 text-[12.5px] text-fg-2">Por esta cadena de requisitos pendientes, aunque tomes más créditos no puedes terminar antes:</p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed font-semibold">{critica.map((id) => nombreRamo(ctx, id)).join(" → ")}</p>
            </div>
          )}
          <button type="button" onClick={() => irA("malla")} className="flex items-center gap-1 text-[13px] font-semibold text-accent hover:underline">
            ¿Algo no cuadra? Corrígelo en Mi malla <ArrowRight className="size-4" />
          </button>
        </div>
      </details>

      <p className="px-1 text-[12px] text-fg-3">
        El plan respeta requisitos, tu máximo de créditos, tus ramos en curso y las reglas de práctica. No puede garantizar horarios, cupos ni que un ramo se dicte: confírmalo con tu universidad antes de inscribir.
      </p>

      <Popover ancla={anclaMover} abierto={!!mover && editando && !esGuardado} onCerrar={() => setMover(null)} ancho={280}>
        <p className="px-2.5 py-1 text-[11.5px] font-bold text-fg-3">Mover a…</p>
        {destinos.length === 0 && !puedeAbrirSemNuevo && (
          <p className="px-2.5 py-2 text-[12.5px] text-fg-2">No hay otro semestre donde quepa y cumpla requisitos.</p>
        )}
        {destinos.map((s) => (
          <OpcionMenu
            key={s.numero}
            onClick={() => {
              aplicar(mover!.ramo.id, mover!.origen, s.numero);
              setMover(null);
            }}
            descripcion={`Hoy tiene ${s.creditos} de ${max} créditos`}
          >
            Semestre {s.numero}
          </OpcionMenu>
        ))}
        {puedeAbrirSemNuevo && numSemNuevo !== null && (
          <OpcionMenu
            icono={<Plus className="size-4" />}
            onClick={() => {
              aplicar(mover!.ramo.id, mover!.origen, numSemNuevo);
              setMover(null);
            }}
            descripcion="Abre un semestre adicional más liviano"
          >
            Semestre {numSemNuevo} (nuevo)
          </OpcionMenu>
        )}
        {bloqueadosAlMover.length > 0 && (
          <div className="mt-1 border-t border-line px-2.5 pt-2 pb-1">
            <p className="text-[11px] font-bold text-fg-3">No disponible en:</p>
            <ul className="mt-1 space-y-1 text-[11.5px] text-fg-2">
              {bloqueadosAlMover.map((b) => (
                <li key={b.numero}>
                  <strong>Sem. {b.numero}:</strong> {b.motivo}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Popover>
    </div>
  );
}
