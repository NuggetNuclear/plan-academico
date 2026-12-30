import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  GripVertical,
  LayoutGrid,
  List,
  MoveRight,
  Plus,
} from "lucide-react";
import { useMemo, useState } from "react";
import { nombreRamo, siglaRamo } from "../../core/academic";
import { etiquetaVeranoDespues, fechaEgreso, fechaReferenciaPlan } from "../../core/curriculum";
import { plural } from "../../core/format";
import {
  creditosSobrecupo,
  deudaPracticaEnPlan,
  esPracticaSobrecupo,
  motivoBloqueoMovimiento,
  nuevoSemestreNumero,
  puedeMoverRamo,
  type Plan,
  type SemestrePlan,
  type TipoPalanca,
} from "../../core/planner";
import type { Ramo } from "../../core/types";
import { useCtx } from "../../store/app";
import { colorTipo } from "../../ui/comun";
import { Insignia, cx } from "../../ui/primitives";

export interface InfoArrastreDestino {
  valido: boolean;
  motivo: string | null;
  creditosProyectados: number;
  maxCreditos: number;
  esHover: boolean;
}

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

function etiquetaSemestreCorta(sem: SemestrePlan, verano: string) {
  if (sem.tipo === "cursando") return `Semestre ${sem.numero} · en curso`;
  if (sem.tipo === "overflow") return "Por definir";
  if (sem.tipo === "verano") return `${verano} ${sem.numero}`;
  return `Semestre ${sem.numero}`;
}

interface Props {
  plan: Plan;
  futuros: SemestrePlan[];
  proximo?: SemestrePlan;
  verano: string;
  topeActivo: number;
  editable: boolean;
  editando: boolean;
  reprobadosOverride?: ReadonlySet<string>;
  replanificadosIds: ReadonlySet<string>;
  fallosProyectados: Record<string, number>;
  criticaSet: ReadonlySet<string>;
  pendientesSet: ReadonlySet<string>;
  bloqueadosMap: ReadonlyMap<string, string[]>;
  arrastrando: { ramo: Ramo; origen: number } | null;
  numSemNuevoPlan: number | null;
  estadoDestino: (destino: number) => InfoArrastreDestino | null;
  onDragStartRamo: (ramo: Ramo, origen: number) => void;
  onDragEndRamo: () => void;
  onDragOverSemestre: (e: React.DragEvent, destino: number) => void;
  onDragLeaveSemestre: (destino: number) => void;
  onDropSemestre: (e: React.DragEvent, destino: number) => void;
  onMover: (ramo: Ramo, origen: number, el: HTMLElement) => void;
  onMoverDirecto: (ramoId: string, origen: number, destino: number) => void;
  onActivarEdicion: () => void;
  electivosAlFinal: boolean;
  onToggleElectivosAlFinal: (v: boolean) => void;
}

export function TableroSemestres({
  plan,
  futuros,
  proximo,
  verano,
  topeActivo,
  editable,
  editando,
  reprobadosOverride,
  replanificadosIds,
  fallosProyectados,
  criticaSet,
  pendientesSet,
  bloqueadosMap,
  arrastrando,
  numSemNuevoPlan,
  estadoDestino,
  onDragStartRamo,
  onDragEndRamo,
  onDragOverSemestre,
  onDragLeaveSemestre,
  onDropSemestre,
  onMover,
  onMoverDirecto,
  onActivarEdicion,
  electivosAlFinal,
  onToggleElectivosAlFinal,
}: Props) {
  const ctx = useCtx();
  const [vista, setVista] = useState<"tablero" | "lista">("tablero");
  const [focoId, setFocoId] = useState<string | null>(null);

  const esIntensivo = plan.modo === "cram" || plan.modo === "mega-cram";
  const tieneCursando = plan.semestres.some((s) => s.tipo === "cursando");
  const hoyRef = fechaReferenciaPlan(!tieneCursando);
  const activoId = arrastrando?.ramo.id ?? focoId;

  // Prerrequisitos directos y ramos que desbloquea el ramo enfocado/arrastrado
  const { reqsDeActivo, desbloqueaActivo } = useMemo(() => {
    const reqs = new Set<string>();
    const abre = new Set<string>();
    if (!activoId) return { reqsDeActivo: reqs, desbloqueaActivo: abre };
    const r = ctx.cur.map[activoId];
    r?.req.forEach((id) => reqs.add(id));
    (ctx.cur.desbloquea[activoId] ?? []).forEach((id) => {
      if (pendientesSet.has(id)) abre.add(id);
    });
    return { reqsDeActivo: reqs, desbloqueaActivo: abre };
  }, [activoId, ctx.cur, pendientesSet]);

  const destinoNuevoSem =
    editable && arrastrando && numSemNuevoPlan !== null ? estadoDestino(numSemNuevoPlan) : null;

  return (
    <section aria-labelledby="plan-tablero-titulo" className="space-y-3">
      {/* Barra superior del tablero: título + leyenda viva de dependencias + switch Tablero/Lista */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="min-w-0 flex-1">
          <h2 id="plan-tablero-titulo" className="text-[16px] font-extrabold tracking-tight text-fg sm:text-[17px]">
            Tu mapa de semestres{" "}
            <span className="text-[13px] font-semibold text-fg-3">
              · {plural(futuros.length, "periodo")}
            </span>
          </h2>
          <p className="mt-0.5 text-[12px] text-fg-2">
            {arrastrando ? (
              <strong className="text-accent">
                Arrastrando {nombreRamo(ctx, arrastrando.ramo.id)} — suéltalo en cualquier columna habilitada.
              </strong>
            ) : editable ? (
              "Pasa el cursor por un ramo para ver sus requisitos y qué abre. Arrástralo o tócalo para moverlo."
            ) : (
              "Pasa el cursor por un ramo para ver sus requisitos y qué abre en los semestres siguientes."
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={electivosAlFinal}
            onClick={() => onToggleElectivosAlFinal(!electivosAlFinal)}
            title="En los planes automáticos, deja los electivos profesionales para los últimos semestres sin alargar tu egreso"
            className={cx(
              "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[12px] font-bold transition-colors",
              electivosAlFinal
                ? "border-accent bg-accent-soft text-accent"
                : "border-line-strong bg-surface text-fg-2 hover:bg-surface-2 hover:text-fg",
            )}
          >
            Electivos al final
          </button>
          {editable && !editando && (
            <button
              type="button"
              onClick={onActivarEdicion}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 text-[12px] font-bold text-accent hover:bg-accent-soft"
            >
              Flechas rápidas
            </button>
          )}
          <div
            role="group"
            aria-label="Formato del plan de semestres"
            className="inline-flex rounded-full bg-surface-2 p-0.5"
          >
            <button
              type="button"
              aria-pressed={vista === "tablero"}
              onClick={() => setVista("tablero")}
              className={cx(
                "inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-bold transition-colors",
                vista === "tablero" ? "bg-surface text-fg shadow-soft" : "text-fg-2 hover:text-fg",
              )}
            >
              <LayoutGrid aria-hidden="true" className="size-3.5" />
              <span>Tablero</span>
            </button>
            <button
              type="button"
              aria-pressed={vista === "lista"}
              onClick={() => setVista("lista")}
              className={cx(
                "inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-bold transition-colors",
                vista === "lista" ? "bg-surface text-fg shadow-soft" : "text-fg-2 hover:text-fg",
              )}
            >
              <List aria-hidden="true" className="size-3.5" />
              <span>Lista</span>
            </button>
          </div>
        </div>
      </div>

      {/* Leyenda fija: reserva altura siempre para evitar que el tablero salte al hacer hover */}
      <div
        role="status"
        aria-live="polite"
        className={cx(
          "flex min-h-[38px] flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border px-3.5 py-2 text-[12px] transition-colors",
          activoId
            ? "border-line-strong bg-surface-2"
            : "border-line/70 bg-surface-2/50 text-fg-3",
        )}
      >
        {activoId ? (
          <>
            <span className="max-w-full truncate font-bold text-fg">{nombreRamo(ctx, activoId)}:</span>
            <span className="inline-flex shrink-0 items-center gap-1.5 text-fg-2">
              <span className="size-2 rounded-full bg-warn" aria-hidden="true" />
              Requisitos ({reqsDeActivo.size})
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 text-fg-2">
              <span className="size-2 rounded-full bg-ok" aria-hidden="true" />
              Desbloquea ({desbloqueaActivo.size})
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex shrink-0 items-center gap-1.5">
              <span className="size-2 rounded-full bg-warn" aria-hidden="true" />
              Requisitos
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5">
              <span className="size-2 rounded-full bg-ok" aria-hidden="true" />
              Desbloquea
            </span>
            <span className="hidden text-fg-3 sm:inline">
              · Pasa el cursor por un ramo para resaltarlos
            </span>
          </>
        )}
      </div>

      {/* Contenedor del tablero (columnas lado a lado) o lista vertical */}
      <div
        className={cx(
          vista === "tablero"
            ? "flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2"
            : "grid grid-cols-1 gap-3 md:grid-cols-2",
        )}
      >
        {futuros.map((sem) => {
          const esProximo = sem === proximo;
          const esCursando = sem.tipo === "cursando";
          const esFuturo = sem.tipo === "futuro";
          const destino = editable && esFuturo ? estadoDestino(sem.numero) : null;
          const cal = esFuturo || esCursando
            ? fechaEgreso(ctx.st.semestreActual, sem.numero, ctx.st.congelaciones, hoyRef)
            : sem.tipo === "verano"
              ? `${etiquetaVeranoDespues(ctx.st.semestreActual, sem.numero, ctx.st.congelaciones, hoyRef)} · tras Sem. ${sem.numero}`
              : null;
          const sobrecupo =
            esFuturo && !esIntensivo ? creditosSobrecupo(ctx, sem.ramos) : 0;
          const pct = Math.min(100, Math.round((sem.creditos / Math.max(1, topeActivo)) * 100));
          const excede = sem.creditos > ctx.cur.maxCreditosSemestre;

          return (
            <div
              key={`${sem.tipo}-${sem.numero}`}
              onDragOver={editable && esFuturo ? (e) => onDragOverSemestre(e, sem.numero) : undefined}
              onDragLeave={
                editable && esFuturo
                  ? (e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        onDragLeaveSemestre(sem.numero);
                      }
                    }
                  : undefined
              }
              onDrop={editable && esFuturo ? (e) => onDropSemestre(e, sem.numero) : undefined}
              className={cx(
                "flex min-w-0 flex-col rounded-2xl border bg-surface p-3 transition-all",
                vista === "tablero" && "w-[272px] shrink-0 snap-start sm:w-[288px]",
                destino
                  ? destino.valido
                    ? destino.esHover
                      ? "border-accent bg-accent-soft/45 ring-2 ring-accent/35"
                      : "border-dashed border-accent/65 bg-accent-soft/15"
                    : destino.esHover
                      ? "border-danger/60 bg-danger-soft/35"
                      : "border-dashed border-line opacity-65"
                  : esProximo
                    ? "border-accent/45 shadow-soft"
                    : sem.tipo === "overflow"
                      ? "border-warn/50 bg-warn-soft/20"
                      : "border-line",
              )}
            >
              {/* Cabecera de la columna */}
              <div className="border-b border-line pb-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {esCursando && (
                      <p className="text-[11px] font-extrabold tracking-wide text-info uppercase">
                        Semestre actual
                      </p>
                    )}
                    {esProximo && (
                      <p className="text-[11px] font-extrabold tracking-wide text-accent uppercase">
                        Tu próximo semestre
                      </p>
                    )}
                    <h3 className="truncate text-[14.5px] font-extrabold text-fg">
                      {etiquetaSemestreCorta(sem, verano)}
                    </h3>
                    {cal && <p className="text-[11.5px] font-medium text-fg-3">{cal}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <span
                      className={cx(
                        "font-mono text-[12px] font-extrabold tabular",
                        excede ? "text-danger" : "text-fg",
                      )}
                    >
                      {sem.creditos}
                      {esFuturo ? `/${topeActivo}` : ""} cr
                    </span>
                    <span className="block text-[10.5px] font-semibold text-fg-3">
                      {plural(sem.ramos.length, "ramo")}
                    </span>
                  </div>
                </div>

                {/* Barra de créditos */}
                {esFuturo && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
                    <div
                      className={cx("h-full rounded-full transition-all", excede ? "bg-danger" : "bg-accent")}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}

                {/* Feedback en vivo al arrastrar sobre esta columna */}
                {destino && (
                  <div className="mt-2">
                    {destino.valido ? (
                      <Insignia tono="acento">
                        {destino.esHover ? "Soltar aquí" : "Disponible"} · {destino.creditosProyectados}/
                        {destino.maxCreditos} cr
                      </Insignia>
                    ) : (
                      <Insignia tono="danger">{destino.motivo ?? "No disponible"}</Insignia>
                    )}
                  </div>
                )}

                {/* Palancas del semestre (ej. sobrecarga / verano) */}
                {(sem.palancas ?? []).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(sem.palancas ?? []).map((p, idx) => (
                      <Insignia key={`${p.tipo}-${idx}`} tono={tonoPalanca(p.tipo)} title={p.tramite}>
                        {p.etiqueta}
                      </Insignia>
                    ))}
                  </div>
                )}
                {sobrecupo > 0 && (
                  <p className="mt-1 text-[11px] font-semibold text-warn">+{sobrecupo} cr práctica en sobrecupo</p>
                )}
              </div>

              {/* Tarjetas de ramos de la columna */}
              <ul className="mt-2.5 flex-1 space-y-2">
                {sem.ramos.map((ramo) => {
                  const nombre = nombreRamo(ctx, ramo.id);
                  const sigla = siglaRamo(ctx, ramo.id);
                  const movible = editable && (esFuturo || (sem.tipo === "verano" && !!ramo.reglaPractica));
                  const estaArrastrando = arrastrando?.ramo.id === ramo.id;
                  const esReq = reqsDeActivo.has(ramo.id);
                  const esDesbloqueado = desbloqueaActivo.has(ramo.id);
                  const esFoco = activoId === ramo.id;
                  const atenuado = Boolean(activoId && !esFoco && !esReq && !esDesbloqueado);

                  const esCritico = criticaSet.has(ramo.id);
                  const esReplan = replanificadosIds.has(ramo.id);
                  const intento = (fallosProyectados[ramo.id] ?? 0) + 1;
                  const bloqueo = bloqueadosMap.get(`${sem.numero}:${ramo.id}`);
                  const deuda =
                    sem.tipo !== "verano" && ramo.reglaPractica
                      ? deudaPracticaEnPlan(ctx, plan, sem, ramo, reprobadosOverride)
                      : [];
                  const palancasRamo = (sem.palancas ?? []).filter((p) => p.ramoId === ramo.id);
                  const sobrecupoRamo =
                    sem.tipo !== "verano" && (esIntensivo ? !!ramo.reglaPractica : esPracticaSobrecupo(ctx, ramo));

                  const prevSem =
                    movible && plan.semestres.some((s) => s.tipo === "futuro" && s.numero === sem.numero - 1)
                      ? sem.numero - 1
                      : null;
                  const nextSem = movible
                    ? plan.semestres.some((s) => s.tipo === "futuro" && s.numero === sem.numero + 1)
                      ? sem.numero + 1
                      : nuevoSemestreNumero(plan)
                    : null;
                  const puedePrev =
                    editando &&
                    prevSem !== null &&
                    puedeMoverRamo(ctx, plan, ramo.id, sem.numero, prevSem, reprobadosOverride);
                  const motivoPrev =
                    editando && prevSem !== null && !puedePrev
                      ? motivoBloqueoMovimiento(ctx, plan, ramo.id, sem.numero, prevSem, reprobadosOverride) ??
                        "No disponible"
                      : undefined;
                  const puedeNext =
                    editando &&
                    nextSem !== null &&
                    puedeMoverRamo(ctx, plan, ramo.id, sem.numero, nextSem, reprobadosOverride);
                  const motivoNext =
                    editando && nextSem !== null && !puedeNext
                      ? motivoBloqueoMovimiento(ctx, plan, ramo.id, sem.numero, nextSem, reprobadosOverride) ??
                        "No disponible"
                      : undefined;

                  return (
                    <li
                      key={ramo.id}
                      draggable={movible}
                      onMouseEnter={() => setFocoId(ramo.id)}
                      onMouseLeave={() => setFocoId((cur) => (cur === ramo.id ? null : cur))}
                      onDragStart={
                        movible
                          ? (e) => {
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData(
                                "text/plain",
                                JSON.stringify({ ramoId: ramo.id, origen: sem.numero }),
                              );
                              onDragStartRamo(ramo, sem.numero);
                            }
                          : undefined
                      }
                      onDragEnd={movible ? onDragEndRamo : undefined}
                      style={{ borderLeftColor: colorTipo(ctx.cur, ramo.tipo) }}
                      className={cx(
                        "relative rounded-xl border border-l-[3.5px] bg-surface-2/55 transition-[border-color,background-color,opacity,box-shadow] duration-150",
                        estaArrastrando && "scale-[0.98] opacity-40 ring-2 ring-accent",
                        esFoco && !estaArrastrando && "border-accent bg-accent-soft/35 shadow-soft",
                        esReq && "border-warn bg-warn-soft/45 ring-1 ring-warn/50",
                        esDesbloqueado && "border-ok bg-ok-soft/45 ring-1 ring-ok/50",
                        !esFoco && !esReq && !esDesbloqueado && "border-line",
                        atenuado && "opacity-55",
                        movible && "cursor-grab active:cursor-grabbing",
                      )}
                    >
                      {(esReq || esDesbloqueado) && (
                        <span
                          aria-hidden="true"
                          className={cx(
                            "pointer-events-none absolute -top-2 right-2 z-10 rounded-full px-1.5 py-0.5 text-[9.5px] leading-none font-bold shadow-sm",
                            esReq ? "bg-warn text-white" : "bg-ok text-white",
                          )}
                        >
                          {esReq ? "Requisito" : "Desbloquea"}
                        </span>
                      )}
                      <div className="p-2.5">
                        {movible ? (
                          <button
                            type="button"
                            onFocus={() => setFocoId(ramo.id)}
                            onBlur={() => setFocoId((cur) => (cur === ramo.id ? null : cur))}
                            onClick={(e) => onMover(ramo, sem.numero, e.currentTarget)}
                            aria-label={`Mover ${nombre} desde semestre ${sem.numero}`}
                            className="flex min-h-11 w-full items-start gap-2 text-left"
                          >
                            <GripVertical
                              aria-hidden="true"
                              className="mt-0.5 size-3.5 shrink-0 text-fg-3"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center justify-between gap-1.5">
                                <span className="font-mono text-[11px] font-extrabold text-fg-2">
                                  {sigla}
                                </span>
                                <span className="shrink-0 font-mono text-[10.5px] font-bold text-fg-3 tabular">
                                  {ramo.creditos} cr
                                </span>
                              </span>
                              <span className="mt-0.5 block text-[13px] leading-snug font-bold text-fg">
                                {nombre}
                                {ramo.reglaPractica && (
                                  <Briefcase
                                    aria-label="Práctica profesional"
                                    className="ml-1 inline size-3 text-fg-3"
                                  />
                                )}
                              </span>
                            </span>
                          </button>
                        ) : (
                          <div className="min-w-0">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-mono text-[11px] font-extrabold text-fg-2">{sigla}</span>
                              <span className="shrink-0 font-mono text-[10.5px] font-bold text-fg-3 tabular">
                                {ramo.creditos} cr
                              </span>
                            </div>
                            <p className="mt-0.5 text-[13px] leading-snug font-bold text-fg">
                              {nombre}
                              {ramo.reglaPractica && (
                                <Briefcase
                                  aria-label="Práctica profesional"
                                  className="ml-1 inline size-3 text-fg-3"
                                />
                              )}
                            </p>
                          </div>
                        )}

                        {/* Etiquetas esenciales (compactas y estables, sin saltar al hacer hover) */}
                        {(esCritico ||
                          esReplan ||
                          intento >= 2 ||
                          bloqueo ||
                          deuda.length > 0 ||
                          sobrecupoRamo ||
                          palancasRamo.length > 0) && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {esCritico && <Insignia tono="acento">Ruta crítica</Insignia>}
                            {esReplan && <Insignia tono="warn">Replanificado</Insignia>}
                            {deuda.length > 0 && !palancasRamo.some((p) => p.tipo === "practica-deuda") && (
                              <Insignia tono="warn">Condicionada</Insignia>
                            )}
                            {intento >= 3 ? (
                              <Insignia tono="danger">{intento}.º int. · causal b</Insignia>
                            ) : intento === 2 ? (
                              <Insignia tono="neutro">2.º intento</Insignia>
                            ) : null}
                            {bloqueo && <Insignia tono="danger">Bloqueado</Insignia>}
                            {sobrecupoRamo && <Insignia tono="info">Sobrecupo</Insignia>}
                            {palancasRamo.map((p, i) => (
                              <Insignia key={`${p.tipo}-${i}`} tono={tonoPalanca(p.tipo)} title={p.tramite}>
                                {p.etiqueta}
                              </Insignia>
                            ))}
                          </div>
                        )}

                        {bloqueo && bloqueo.length > 0 && (
                          <p className="mt-1 text-[11px] font-semibold text-danger">
                            Falta: {bloqueo.map((id) => nombreRamo(ctx, id)).join(", ")}
                          </p>
                        )}
                        {deuda.length > 0 && (
                          <p className="mt-1 text-[11px] font-medium text-warn">
                            Con 1 ramo en paralelo: {deuda.map((id) => nombreRamo(ctx, id)).join(", ")}
                          </p>
                        )}

                        {/* Controles rápidos -1 sem / +1 sem en modo edición */}
                        {editando && movible && (
                          <div className="mt-2 flex items-center justify-between gap-1 border-t border-line/70 pt-2">
                            <button
                              type="button"
                              disabled={!puedePrev}
                              title={puedePrev && prevSem !== null ? `Adelantar a Sem. ${prevSem}` : motivoPrev}
                              aria-label={`Mover ${nombre} un semestre antes`}
                              onClick={() => prevSem !== null && onMoverDirecto(ramo.id, sem.numero, prevSem)}
                              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-surface px-2 text-[11.5px] font-bold text-fg-2 hover:bg-accent-soft hover:text-accent disabled:opacity-35"
                            >
                              <ArrowLeft aria-hidden="true" className="size-3.5" />
                              <span>−1 sem</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => onMover(ramo, sem.numero, e.currentTarget)}
                              aria-label={`Elegir semestre para ${nombre}`}
                              className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg bg-accent-soft px-2.5 text-[11.5px] font-bold text-accent hover:bg-accent hover:text-accent-fg"
                            >
                              <MoveRight aria-hidden="true" className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={!puedeNext}
                              title={puedeNext && nextSem !== null ? `Postergar a Sem. ${nextSem}` : motivoNext}
                              aria-label={`Mover ${nombre} un semestre después`}
                              onClick={() => nextSem !== null && onMoverDirecto(ramo.id, sem.numero, nextSem)}
                              className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-surface px-2 text-[11.5px] font-bold text-fg-2 hover:bg-accent-soft hover:text-accent disabled:opacity-35"
                            >
                              <span>+1 sem</span>
                              <ArrowRight aria-hidden="true" className="size-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        {/* Columna "+ Nuevo semestre" al arrastrar un ramo */}
        {editable && arrastrando && numSemNuevoPlan !== null && destinoNuevoSem && (
          <div
            onDragOver={(e) => onDragOverSemestre(e, numSemNuevoPlan)}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                onDragLeaveSemestre(numSemNuevoPlan);
              }
            }}
            onDrop={(e) => onDropSemestre(e, numSemNuevoPlan)}
            className={cx(
              "flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-4 text-center text-[13px] font-bold transition-all",
              vista === "tablero" && "w-[220px] shrink-0 snap-start",
              destinoNuevoSem.valido
                ? destinoNuevoSem.esHover
                  ? "border-accent bg-accent-soft/60 text-accent ring-2 ring-accent/35"
                  : "border-accent/60 bg-accent-soft/20 text-fg"
                : "border-line bg-surface-2/60 text-fg-3 opacity-75",
            )}
          >
            <Plus aria-hidden="true" className="size-5 shrink-0" />
            <span>
              {destinoNuevoSem.valido
                ? `Abrir Semestre ${numSemNuevoPlan} (${destinoNuevoSem.creditosProyectados} cr)`
                : `No se puede abrir Sem. ${numSemNuevoPlan}: ${destinoNuevoSem.motivo ?? "no disponible"}`}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
