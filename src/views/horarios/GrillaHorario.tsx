import { AlertTriangle, Ban, Calendar, Clock, Eye, EyeOff, Grid2x2, List } from "lucide-react";
import { useMemo, useState } from "react";
import { claveBloque } from "../../core/horarios/motor";
import {
  BLOQUES_UDP,
  DIAS_SEMANA,
  type BloqueEvento,
  type DiaSemana,
  type SeccionOferta,
} from "../../core/horarios/types";
import { Boton, Insignia, cx } from "../../ui/primitives";
import { colorDeRamo, etiquetaTipoEvento } from "./colores";

interface CeldaItem {
  sec: SeccionOferta;
  ev: BloqueEvento;
  color: string;
  esCatedraRef?: boolean;
}

interface Props {
  secciones: SeccionOferta[];
  codigosOrden: string[];
  bloquesBloqueados: string[];
  onToggleBloqueo: (clave: string) => void;
  /** Sección en hover (modo manual o selector) para previsualización fantasma. */
  previewSeccion?: SeccionOferta | null;
  ignorarAyudantiaOpcional: boolean;
  ignorarAyudantias?: boolean;
  ignorarAyudantiasRamos?: string[];
  onClickRamo?: (codigo: string) => void;
}

export function GrillaHorario({
  secciones,
  codigosOrden,
  bloquesBloqueados,
  onToggleBloqueo,
  previewSeccion,
  ignorarAyudantiaOpcional,
  ignorarAyudantias = false,
  ignorarAyudantiasRamos,
  onClickRamo,
}: Props) {
  const [mostrarTarde, setMostrarTarde] = useState(false);
  const [diaMovil, setDiaMovil] = useState<DiaSemana>("LU");
  const [vistaMovil, setVistaMovil] = useState<"dia" | "semana">("dia");

  const bloqueadosSet = useMemo(() => new Set(bloquesBloqueados), [bloquesBloqueados]);
  const ignRamosSet = useMemo(() => new Set(ignorarAyudantiasRamos ?? []), [ignorarAyudantiasRamos]);

  const esEventoGris = (codigo: string, tipo: BloqueEvento["tipo"]) =>
    ((ignorarAyudantias || ignRamosSet.has(codigo)) && (tipo === "ayudantia" || tipo === "ayudantia_opcional")) ||
    (ignorarAyudantiaOpcional && tipo === "ayudantia_opcional");

  const { mapa, previewMap, usaSabado, usaTarde, sinHorario } = useMemo(() => {
    const m = new Map<string, CeldaItem[]>();
    let sab = false;
    let tarde = false;
    const sinH: SeccionOferta[] = [];

    for (const sec of secciones) {
      if (!sec.bloques.length) {
        sinH.push(sec);
        continue;
      }
      const color = colorDeRamo(codigosOrden, sec.codigo);
      for (const ev of sec.bloques) {
        if (ev.dia === "SA") sab = true;
        if (ev.bloque === "H" || ev.bloque === "I") tarde = true;
        const k = claveBloque(ev.dia, ev.bloque);
        const arr = m.get(k) ?? [];
        arr.push({ sec, ev, color });
        m.set(k, arr);
      }
      if (sec.esPostulacionAyudante && sec.bloquesCatedraRef?.length) {
        for (const ev of sec.bloquesCatedraRef) {
          if (ev.dia === "SA") sab = true;
          if (ev.bloque === "H" || ev.bloque === "I") tarde = true;
          const k = claveBloque(ev.dia, ev.bloque);
          const arr = m.get(k) ?? [];
          arr.push({ sec, ev, color, esCatedraRef: true });
          m.set(k, arr);
        }
      }
    }

    const pMap = new Map<string, { sec: SeccionOferta; ev: BloqueEvento; tope: boolean }>();
    if (previewSeccion) {
      for (const ev of previewSeccion.bloques) {
        if (ev.dia === "SA") sab = true;
        if (ev.bloque === "H" || ev.bloque === "I") tarde = true;
        const k = claveBloque(ev.dia, ev.bloque);
        const existentes = m.get(k) ?? [];
        const hayTope =
          !esEventoGris(previewSeccion.codigo, ev.tipo) &&
          existentes.some(
            (x) =>
              x.sec.codigo !== previewSeccion.codigo &&
              !esEventoGris(x.sec.codigo, x.ev.tipo),
          );
        pMap.set(k, { sec: previewSeccion, ev, tope: hayTope });
      }
    }

    for (const k of bloqueadosSet) {
      if (k.startsWith("SA-")) sab = true;
      if (k.endsWith("-H") || k.endsWith("-I")) tarde = true;
    }

    return { mapa: m, previewMap: pMap, usaSabado: sab, usaTarde: tarde, sinHorario: sinH };
  }, [secciones, codigosOrden, previewSeccion, bloqueadosSet, ignorarAyudantiaOpcional, ignorarAyudantias, ignRamosSet]);

  const diasVisibles = useMemo(
    () => DIAS_SEMANA.filter((d) => d.id !== "SA" || usaSabado),
    [usaSabado],
  );
  const bloquesVisibles = useMemo(
    () => BLOQUES_UDP.filter((b) => mostrarTarde || usaTarde || (b.id !== "H" && b.id !== "I")),
    [mostrarTarde, usaTarde],
  );

  const conteoPorDia = useMemo(() => {
    const c: Record<DiaSemana, number> = { LU: 0, MA: 0, MI: 0, JU: 0, VI: 0, SA: 0 };
    for (const [k, items] of mapa.entries()) {
      const d = k.split("-")[0] as DiaSemana;
      if (items.length) c[d] += items.length;
    }
    return c;
  }, [mapa]);

  const diaActivo: DiaSemana = diasVisibles.some((d) => d.id === diaMovil) ? diaMovil : "LU";
  const diaActivoNombre = diasVisibles.find((d) => d.id === diaActivo)?.nombre ?? diaActivo;

  return (
    <div className="space-y-3">
      {/* ── Encabezado móvil: selector de día sin scroll + toggle día/semana ── */}
      <div className="space-y-2 md:hidden">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-fg-2">
            {vistaMovil === "dia" ? "Vista diaria" : "Vista semanal completa"}
          </span>
          <button
            type="button"
            aria-pressed={vistaMovil === "semana"}
            onClick={() => setVistaMovil((v) => (v === "dia" ? "semana" : "dia"))}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 text-[12px] font-semibold text-fg-2 hover:text-fg"
          >
            {vistaMovil === "dia" ? <Grid2x2 aria-hidden="true" className="size-3.5" /> : <List aria-hidden="true" className="size-3.5" />}
            <span>{vistaMovil === "dia" ? "Ver semana" : "Ver por día"}</span>
          </button>
        </div>
        <div
          className={cx("grid gap-1", diasVisibles.length === 6 ? "grid-cols-6" : "grid-cols-5")}
          role="tablist"
          aria-label="Días de la semana"
        >
          {diasVisibles.map((d, idxDia) => {
            const activo = vistaMovil === "dia" && diaActivo === d.id;
            const n = conteoPorDia[d.id];
            return (
              <button
                key={d.id}
                type="button"
                role="tab"
                id={`tab-dia-${d.id}`}
                aria-selected={activo}
                aria-label={`${d.nombre}, ${n > 0 ? `${n} ${n === 1 ? "bloque" : "bloques"}` : "sin clases"}`}
                onClick={() => {
                  setDiaMovil(d.id);
                  setVistaMovil("dia");
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") {
                    e.preventDefault();
                    const sig = diasVisibles[(idxDia + 1) % diasVisibles.length];
                    setDiaMovil(sig.id);
                    setVistaMovil("dia");
                  } else if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    const ant = diasVisibles[(idxDia - 1 + diasVisibles.length) % diasVisibles.length];
                    setDiaMovil(ant.id);
                    setVistaMovil("dia");
                  }
                }}
                className={cx(
                  "flex min-h-11 flex-col items-center justify-center rounded-2xl px-1 py-1.5 text-[12px] font-bold transition-colors",
                  activo ? "bg-accent text-accent-fg shadow-soft" : "bg-surface-2 text-fg-2 hover:text-fg",
                )}
              >
                <span aria-hidden="true">{d.corto}</span>
                <span
                  aria-hidden="true"
                  className={cx(
                    "mt-0.5 text-[10px] font-semibold tabular",
                    activo ? "text-accent-fg/85" : n > 0 ? "text-accent" : "text-fg-3",
                  )}
                >
                  {n > 0 ? `${n} bl.` : "—"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Vista móvil por día (timeline vertical táctil) ── */}
      {vistaMovil === "dia" && (
        <div
          role="tabpanel"
          aria-labelledby={`tab-dia-${diaActivo}`}
          className="space-y-1.5 md:hidden"
        >
          {bloquesVisibles.map((b) => {
            const k = claveBloque(diaActivo, b.id);
            const items = mapa.get(k) ?? [];
            const bloqueado = bloqueadosSet.has(k);
            const prev = previewMap.get(k);

            return (
              <div
                key={b.id}
                className={cx(
                  "flex items-stretch gap-2.5 rounded-2xl border p-2 transition-colors",
                  bloqueado
                    ? "border-danger/30 bg-danger-soft/60"
                    : items.length
                      ? "border-line bg-surface"
                      : "border-transparent bg-surface-2/60",
                )}
              >
                <div className="flex w-[62px] shrink-0 flex-col justify-center text-center">
                  <span className="font-mono text-[13px] font-extrabold text-fg">{b.id}</span>
                  <span className="text-[10.5px] font-medium text-fg-3 tabular">{b.inicio}</span>
                  <span className="text-[10px] text-fg-3 tabular">{b.fin}</span>
                </div>

                <div className="min-w-0 flex-1">
                  {items.length > 0 ? (
                    <div className="space-y-1.5">
                      {items.map(({ sec, ev, color, esCatedraRef }, idx) => {
                        const topaCatedraRef =
                          Boolean(esCatedraRef) &&
                          items.some((o) => !o.esCatedraRef && o.sec.paquete !== sec.paquete);
                        const activosEnCelda = items.filter(
                          (o) =>
                            !o.esCatedraRef &&
                            (Boolean(o.sec.esPostulacionAyudante) || !esEventoGris(o.sec.codigo, o.ev.tipo)),
                        );
                        const enTopeAyudantia =
                          !esCatedraRef &&
                          activosEnCelda.length > 1 &&
                          activosEnCelda.some((o) => Boolean(o.sec.esPostulacionAyudante)) &&
                          (Boolean(sec.esPostulacionAyudante) || !esEventoGris(sec.codigo, ev.tipo));
                        const tag = esCatedraRef
                          ? topaCatedraRef
                            ? "Cát. (topa)"
                            : "Cát. (ref.)"
                          : sec.esPostulacionAyudante
                            ? "Ayudante"
                            : etiquetaTipoEvento(ev.tipo);
                        const gris = Boolean(esCatedraRef) || (!sec.esPostulacionAyudante && esEventoGris(sec.codigo, ev.tipo));
                        return (
                          <button
                            key={`${sec.paquete}-${esCatedraRef ? "ref" : "act"}-${idx}`}
                            type="button"
                            onClick={() => onClickRamo?.(sec.codigo)}
                            aria-label={`${sec.codigo} ${sec.nombre}, ${sec.seccion}${tag ? `, ${tag}` : ""}${enTopeAyudantia ? ", con tope en ayudantía" : ""}${gris && !esCatedraRef ? ", ayudantía ignorada" : ""}, ${diaActivoNombre} bloque ${b.id}. Ver secciones`}
                            style={
                              gris
                                ? undefined
                                : {
                                    backgroundColor: `color-mix(in srgb, ${color} 13%, var(--surface))`,
                                    borderColor: `color-mix(in srgb, ${color} 34%, transparent)`,
                                    borderLeftColor: color,
                                  }
                            }
                            className={cx(
                              "flex w-full flex-col rounded-xl border border-l-[3.5px] px-3 py-2 text-left transition-transform active:scale-[0.99]",
                              topaCatedraRef
                                ? "border-dashed border-warn/60 border-l-warn bg-warn-soft/50"
                                : gris
                                  ? "border-dashed border-line-strong border-l-fg-3/50 bg-surface-2/85 opacity-75"
                                  : enTopeAyudantia && "ring-1 ring-warn/70",
                            )}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={cx("font-mono text-[12px] font-extrabold", topaCatedraRef ? "text-warn" : gris && "text-fg-3")}
                                  style={gris ? undefined : { color }}
                                >
                                  {sec.codigo}
                                </span>
                                <span className="rounded-full bg-surface/80 px-1.5 py-0.5 text-[10px] font-bold text-fg-2">
                                  {sec.seccion}
                                </span>
                                {tag && (
                                  <span className={cx("rounded-full px-1.5 py-0.5 text-[10px] font-semibold", topaCatedraRef ? "bg-warn-soft text-warn" : "bg-surface/80 text-fg-2")}>
                                    {gris && !esCatedraRef ? `${tag} (ign.)` : tag}
                                  </span>
                                )}
                                {enTopeAyudantia && sec.esPostulacionAyudante && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-warn-soft px-1.5 py-0.5 text-[10px] font-bold text-warn">
                                    <AlertTriangle aria-hidden="true" className="size-2.5" /> Tope
                                  </span>
                                )}
                              </span>
                              <span className="font-mono text-[10.5px] text-fg-3">{sec.paquete}</span>
                            </div>
                            <p className={cx("mt-0.5 text-[13px] leading-snug font-bold", gris ? "text-fg-2" : "text-fg")}>
                              {sec.nombre}
                            </p>
                            {(ev.profesor || sec.profesor) && (
                              <p className="mt-0.5 truncate text-[11.5px] text-fg-3">
                                {ev.tipo === "laboratorio" && ev.profesor
                                  ? `Prof. lab: ${ev.profesor}`
                                  : ev.profesor || sec.profesor}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : prev ? (
                    <div
                      className={cx(
                        "rounded-xl border-2 border-dashed px-3 py-2 text-[12px]",
                        prev.tope ? "border-danger bg-danger-soft text-danger" : "border-accent bg-accent-soft text-accent",
                      )}
                    >
                      <strong>{prev.sec.codigo}</strong> · {prev.sec.seccion} ({prev.ev.descripcion})
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToggleBloqueo(k)}
                      aria-pressed={bloqueado}
                      aria-label={
                        bloqueado
                          ? `Desbloquear ${diaActivoNombre} bloque ${b.id}`
                          : `Bloquear ${diaActivoNombre} bloque ${b.id}`
                      }
                      className="flex h-full min-h-[44px] w-full items-center justify-between rounded-xl px-3 text-[12px] font-medium text-fg-3 transition-colors hover:bg-surface hover:text-fg-2"
                    >
                      {bloqueado ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-danger">
                          <Ban aria-hidden="true" className="size-3.5" /> Bloqueado (toca para liberar)
                        </span>
                      ) : (
                        <span>Libre · toca para bloquear</span>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Vista Desktop (siempre visible en md+) y vista "Semana" en móvil ── */}
      <div className={cx(vistaMovil === "semana" ? "block" : "hidden md:block")}>
        <div className="scroll-x rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[620px] border-collapse table-fixed">
            <caption className="sr-only">Horario semanal de clases</caption>
            <thead>
              <tr className="border-b border-line bg-surface-2/70">
                <th scope="col" className="w-[82px] px-2 py-2.5 text-center text-[11px] font-bold tracking-wide text-fg-3 uppercase">
                  Bloque
                </th>
                {diasVisibles.map((d) => (
                  <th
                    key={d.id}
                    scope="col"
                    className="border-l border-line px-2 py-2.5 text-center text-[12px] font-bold text-fg"
                  >
                    <span className="hidden sm:inline">{d.nombre}</span>
                    <span className="sm:hidden">{d.corto}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bloquesVisibles.map((b) => (
                <tr key={b.id} className="border-b border-line last:border-b-0">
                  <th
                    scope="row"
                    className="bg-surface-2/35 px-1.5 py-2 text-center align-middle font-normal"
                  >
                    <span className="block font-mono text-[13px] font-extrabold text-fg">{b.id}</span>
                    <span className="block text-[10px] leading-tight text-fg-3 tabular">
                      {b.inicio}
                      <br />
                      {b.fin}
                    </span>
                  </th>
                  {diasVisibles.map((d) => {
                    const k = claveBloque(d.id, b.id);
                    const items = mapa.get(k) ?? [];
                    const bloqueado = bloqueadosSet.has(k);
                    const prev = previewMap.get(k);

                    return (
                      <td
                        key={k}
                        className={cx(
                          "h-[76px] border-l border-line p-1 align-top transition-colors",
                          bloqueado && "bg-danger-soft/55",
                        )}
                      >
                        <div className="flex h-full flex-col gap-1">
                          {items.map(({ sec, ev, color, esCatedraRef }, idx) => {
                            const topaCatedraRef =
                              Boolean(esCatedraRef) &&
                              items.some((o) => !o.esCatedraRef && o.sec.paquete !== sec.paquete);
                            const activosEnCelda = items.filter(
                              (o) =>
                                !o.esCatedraRef &&
                                (Boolean(o.sec.esPostulacionAyudante) || !esEventoGris(o.sec.codigo, o.ev.tipo)),
                            );
                            const enTopeAyudantia =
                              !esCatedraRef &&
                              activosEnCelda.length > 1 &&
                              activosEnCelda.some((o) => Boolean(o.sec.esPostulacionAyudante)) &&
                              (Boolean(sec.esPostulacionAyudante) || !esEventoGris(sec.codigo, ev.tipo));
                            const tag = esCatedraRef
                              ? topaCatedraRef
                                ? "Cát. (topa)"
                                : "Cát. (ref.)"
                              : sec.esPostulacionAyudante
                                ? "Ayudante"
                                : etiquetaTipoEvento(ev.tipo);
                            const gris = Boolean(esCatedraRef) || (!sec.esPostulacionAyudante && esEventoGris(sec.codigo, ev.tipo));
                            const opcional = !esCatedraRef && !sec.esPostulacionAyudante && ev.tipo === "ayudantia_opcional";
                            return (
                              <button
                                key={`${sec.paquete}-${esCatedraRef ? "ref" : "act"}-${idx}`}
                                type="button"
                                onClick={() => onClickRamo?.(sec.codigo)}
                                aria-label={`${sec.codigo} ${sec.nombre}, ${sec.seccion}${tag ? `, ${tag}` : ""}${enTopeAyudantia ? ", con tope en ayudantía" : ""}${gris && !esCatedraRef ? ", ayudantía ignorada" : ""}, ${d.nombre} bloque ${b.id}. Ver secciones`}
                                title={`${sec.codigo} ${sec.nombre} · ${sec.seccion} (${ev.descripcion})${enTopeAyudantia ? " · Tope permitido en ayudantía" : ""}${esCatedraRef ? (topaCatedraRef ? " · Cátedra de referencia (topa con tus clases)" : " · Cátedra de referencia") : gris ? " · Ignorada" : ""}${ev.profesor ? ` · Prof. ${ev.profesor}` : ""}`}
                                style={
                                  gris
                                    ? undefined
                                    : {
                                        backgroundColor: `color-mix(in srgb, ${color} ${opcional ? "8%" : "13%"}, var(--surface))`,
                                        borderColor: `color-mix(in srgb, ${color} 36%, transparent)`,
                                        borderLeftColor: color,
                                      }
                                }
                                className={cx(
                                  "group flex flex-1 flex-col justify-between rounded-xl border border-l-[3.5px] px-2 py-1.5 text-left transition-all hover:brightness-[0.98] dark:hover:brightness-110",
                                  topaCatedraRef
                                    ? "border-dashed border-warn/60 border-l-warn bg-warn-soft/50"
                                    : gris
                                      ? "border-dashed border-line-strong border-l-fg-3/50 bg-surface-2/85 opacity-75"
                                      : enTopeAyudantia
                                        ? "ring-1 ring-warn/70"
                                        : opcional && "border-dashed",
                                )}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span
                                    className={cx(
                                      "truncate font-mono text-[11px] font-extrabold tracking-tight",
                                      topaCatedraRef ? "text-warn" : gris && "text-fg-3",
                                    )}
                                    style={gris ? undefined : { color }}
                                  >
                                    {sec.codigo}
                                  </span>
                                  <span className="shrink-0 rounded-md bg-surface/85 px-1 py-px text-[9.5px] font-bold text-fg-2">
                                    {sec.seccion.replace(/Sección\s*/i, "S")}
                                  </span>
                                </div>
                                <p className={cx("mt-0.5 line-clamp-2 text-[11px] leading-tight font-semibold", gris ? "text-fg-2" : "text-fg")}>
                                  {sec.nombre}
                                </p>
                                <div className="mt-1 flex items-center justify-between gap-1">
                                  <div className="flex min-w-0 flex-wrap items-center gap-1">
                                    {tag && (
                                      <span className={cx("shrink-0 rounded px-1 py-px text-[9.5px] font-semibold", topaCatedraRef ? "bg-warn-soft text-warn" : "bg-surface/80 text-fg-2")}>
                                        {gris && !esCatedraRef ? `${tag} (ign.)` : tag}
                                      </span>
                                    )}
                                    {enTopeAyudantia && sec.esPostulacionAyudante && (
                                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-warn-soft px-1 py-px text-[9.5px] font-bold text-warn">
                                        <AlertTriangle aria-hidden="true" className="size-2.5" /> Tope
                                      </span>
                                    )}
                                    {(!tag || ev.tipo === "laboratorio") && (ev.profesor || sec.profesor) && (
                                      <span className="min-w-0 truncate text-[9.5px] text-fg-3">
                                        {(ev.profesor || sec.profesor).split(" ").slice(0, 2).join(" ")}
                                      </span>
                                    )}
                                  </div>
                                  {sec.bLearning && (
                                    <span className="shrink-0 rounded bg-info-soft px-1 text-[9px] font-bold text-info">BL</span>
                                  )}
                                </div>
                              </button>
                            );
                          })}

                          {prev && (
                            <div
                              className={cx(
                                "flex flex-1 flex-col justify-center rounded-xl border-2 border-dashed px-2 py-1 text-left text-[10.5px] font-bold",
                                prev.tope
                                  ? "border-danger bg-danger-soft text-danger"
                                  : "border-accent bg-accent-soft text-accent",
                              )}
                            >
                              <span className="truncate font-mono">{prev.sec.codigo}</span>
                              <span className="truncate text-[9.5px] font-semibold">
                                {prev.tope ? "Tope de horario" : prev.sec.seccion}
                              </span>
                            </div>
                          )}

                          {!items.length && !prev && (
                            <button
                              type="button"
                              onClick={() => onToggleBloqueo(k)}
                              aria-pressed={bloqueado}
                              aria-label={
                                bloqueado
                                  ? `Desbloquear ${d.nombre} bloque ${b.id}`
                                  : `Bloquear ${d.nombre} bloque ${b.id}`
                              }
                              className={cx(
                                "group flex h-full w-full flex-col items-center justify-center rounded-xl text-[10.5px] font-semibold transition-colors",
                                bloqueado
                                  ? "text-danger hover:bg-danger-soft"
                                  : "text-transparent hover:bg-surface-2 hover:text-fg-3",
                              )}
                            >
                              {bloqueado ? (
                                <>
                                  <Ban aria-hidden="true" className="size-3.5" />
                                  <span className="mt-0.5 text-[9.5px]">Bloqueado</span>
                                </>
                              ) : (
                                <span className="opacity-0 transition-opacity group-hover:opacity-100">Bloquear</span>
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Pie de grilla: mostrar bloques H-I y ramos sin horario fijo ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-fg-3">
        <span className="inline-flex items-center gap-1.5">
          <Clock className="size-3.5" />
          <span className="hidden md:inline">Haz clic en cualquier celda libre para bloquear ese bloque horario.</span>
          <span className="md:hidden">Toca cualquier bloque libre para bloquear ese horario.</span>
        </span>
        {!usaTarde && (
          <Boton
            variante="fantasma"
            tamano="sm"
            aria-pressed={mostrarTarde}
            icono={mostrarTarde ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            onClick={() => setMostrarTarde((v) => !v)}
          >
            {mostrarTarde ? "Ocultar bloques H–I" : "Mostrar bloques H–I (18:50–21:35)"}
          </Boton>
        )}
      </div>

      {sinHorario.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface-2/60 px-3.5 py-2.5 text-[12.5px]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-fg-2">
            <Calendar className="size-3.5 text-accent" />
            Sin horario fijo en grilla:
          </span>
          {sinHorario.map((s) => (
            <Insignia key={s.paquete} tono="acento">
              {s.codigo} · {s.nombre} ({s.seccion})
            </Insignia>
          ))}
        </div>
      )}
    </div>
  );
}
