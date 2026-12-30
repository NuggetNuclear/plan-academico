import {
  AlertTriangle,
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { normalizarTexto } from "../../core/format";
import {
  filtrarSeccionesRamo,
  ramoModoAyudante,
  verificarTopeSeccion,
} from "../../core/horarios/motor";
import type { InfoRamoOferta } from "../../core/horarios/malla";
import type {
  DiaSemana,
  FiltrosGenerador,
  OfertaAcademica,
  RamoOferta,
  SeccionOferta,
} from "../../core/horarios/types";
import { Boton, Insignia, Interruptor, cx } from "../../ui/primitives";
import { colorDeRamo, profesorLabDeSeccion, resumenBloques } from "./colores";

type FiltroCatalogo = "todos" | "disponibles" | "electivos" | "ayudante";

const DIAS_LV: { id: DiaSemana; letra: string; nombre: string }[] = [
  { id: "LU", letra: "L", nombre: "Lunes" },
  { id: "MA", letra: "M", nombre: "Martes" },
  { id: "MI", letra: "M", nombre: "Miércoles" },
  { id: "JU", letra: "J", nombre: "Jueves" },
  { id: "VI", letra: "V", nombre: "Viernes" },
];

function PuntosDiasLV({ dias }: { dias: Set<DiaSemana> }) {
  const activos = DIAS_LV.filter((d) => dias.has(d.id)).map((d) => d.nombre);
  const etiqueta = activos.length ? `Días L–V: ${activos.join(", ")}` : "Sin bloques L–V";
  return (
    <span
      title={etiqueta}
      aria-label={etiqueta}
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-2/80 px-1.5 py-0.5"
    >
      {DIAS_LV.map((d) => {
        const tiene = dias.has(d.id);
        return (
          <span key={d.id} aria-hidden="true" className="flex flex-col items-center gap-[2px]">
            <span className={cx("size-1.5 rounded-full", tiene ? "bg-ok" : "bg-fg-3/25")} />
            <span className={cx("text-[8px] leading-none font-bold", tiene ? "text-ok" : "text-fg-3/60")}>
              {d.letra}
            </span>
          </span>
        );
      })}
    </span>
  );
}

interface Props {
  oferta: OfertaAcademica;
  infoPorCodigo: Map<string, InfoRamoOferta>;
  seleccionados: string[];
  onToggleRamo: (codigo: string) => void;
  onCargarRecomendados: () => void;
  onLimpiarSeleccion: () => void;
  modo: "auto" | "manual";
  filtros: FiltrosGenerador;
  onFijarSeccion: (codigo: string, paquete: string | null) => void;
  onToggleExcluirPaquete: (paquete: string) => void;
  onToggleIgnorarAyudantiaRamo: (codigo: string) => void;
  /** En modo manual: paquete elegido por código de ramo. */
  seleccionManual: Record<string, string>;
  seccionesManualesActivas: SeccionOferta[];
  onElegirSeccionManual: (codigo: string, paquete: string) => void;
  onHoverSeccion: (sec: SeccionOferta | null) => void;
  ramoExpandido: string | null;
  onExpandirRamo: (codigo: string | null) => void;
  maxCreditos: number;
  maxCreditosSobrecarga: number;
  modoCondicional: boolean;
  onToggleModoCondicional: (v: boolean) => void;
  tieneAvanceMalla: boolean;
  /** Modo Ayudante: postular a ayudantías de ramos aprobados. */
  modoAyudante: boolean;
  onToggleModoAyudante: (v: boolean) => void;
  incluirLabAyudante: boolean;
  onToggleIncluirLabAyudante: (v: boolean) => void;
  ayudantiasSeleccionadas: string[];
  ayudantiasPaquetes: Record<string, string[]>;
  onToggleAyudantia: (codigo: string) => void;
  onTogglePaqueteAyudantia: (codigo: string, paquete: string) => void;
  /** Todas las secciones actualmente visibles en la grilla (para alertar topes en Modo Ayudante). */
  seccionesActivas: SeccionOferta[];
  onIrAMalla: () => void;
}

function tonoEstado(info?: InfoRamoOferta): "ok" | "acento" | "warn" | "info" | "neutro" {
  if (!info) return "neutro";
  if (info.estado === "disponible") return "ok";
  if (info.estado === "electivo") return "acento";
  if (info.estado === "bloqueado") return "warn";
  if (info.estado === "aprobado" || info.estado === "cursando") return "info";
  return "neutro";
}

export function SelectorRamos({
  oferta,
  infoPorCodigo,
  seleccionados,
  onToggleRamo,
  onCargarRecomendados,
  onLimpiarSeleccion,
  modo,
  filtros,
  onFijarSeccion,
  onToggleExcluirPaquete,
  onToggleIgnorarAyudantiaRamo,
  seleccionManual,
  seccionesManualesActivas,
  onElegirSeccionManual,
  onHoverSeccion,
  ramoExpandido,
  onExpandirRamo,
  maxCreditos,
  maxCreditosSobrecarga,
  modoCondicional,
  onToggleModoCondicional,
  tieneAvanceMalla,
  modoAyudante,
  onToggleModoAyudante,
  incluirLabAyudante,
  onToggleIncluirLabAyudante,
  ayudantiasSeleccionadas,
  ayudantiasPaquetes,
  onToggleAyudantia,
  onTogglePaqueteAyudantia,
  seccionesActivas,
  onIrAMalla,
}: Props) {
  const [busqueda, setBusqueda] = useState("");
  const [filtroCat, setFiltroCat] = useState<FiltroCatalogo>(tieneAvanceMalla ? "disponibles" : "todos");

  const selSet = useMemo(() => new Set(seleccionados), [seleccionados]);
  const ayudSet = useMemo(() => new Set(ayudantiasSeleccionadas), [ayudantiasSeleccionadas]);
  const codigosCombinados = useMemo(
    () => [...seleccionados, ...ayudantiasSeleccionadas.filter((c) => !selSet.has(c))],
    [seleccionados, ayudantiasSeleccionadas, selSet],
  );
  const ramosPorCodigo = useMemo(
    () => new Map(oferta.ramos.map((r) => [r.codigo, r])),
    [oferta],
  );

  const ramosSeleccionados = useMemo(
    () => [
      ...seleccionados
        .map((c) => ramosPorCodigo.get(c))
        .filter((r): r is RamoOferta => Boolean(r))
        .map((ramo) => ({ ramo, esAyudante: false })),
      ...(modoAyudante
        ? ayudantiasSeleccionadas
            .filter((c) => !selSet.has(c))
            .map((c) => ramosPorCodigo.get(c))
            .filter((r): r is RamoOferta => Boolean(r))
            .map((ramo) => ({ ramo: ramoModoAyudante(ramo, incluirLabAyudante), esAyudante: true }))
        : []),
    ],
    [seleccionados, ayudantiasSeleccionadas, selSet, ramosPorCodigo, modoAyudante, incluirLabAyudante],
  );

  const totalCreditos = ramosSeleccionados.reduce((s, x) => s + (x.esAyudante ? 0 : x.ramo.creditos), 0);
  const topeActivo = modoCondicional ? maxCreditosSobrecarga : maxCreditos;
  const pctCreditos = Math.min(100, Math.round((totalCreditos / Math.max(1, topeActivo)) * 100));
  const enSobrecarga = totalCreditos > maxCreditos && totalCreditos <= maxCreditosSobrecarga;
  const excedeSobrecarga = totalCreditos > maxCreditosSobrecarga;
  const excedeCreditos = totalCreditos > maxCreditos;

  const aprobadosEnOfertaCount = useMemo(
    () => oferta.ramos.filter((r) => infoPorCodigo.get(r.codigo)?.estado === "aprobado").length,
    [oferta.ramos, infoPorCodigo],
  );

  const filtroActivo: FiltroCatalogo = !modoAyudante && filtroCat === "ayudante"
    ? (tieneAvanceMalla ? "disponibles" : "todos")
    : filtroCat;

  const catalogoFiltrado = useMemo(() => {
    const q = normalizarTexto(busqueda.trim());
    return oferta.ramos
      .filter((r) => {
        const info = infoPorCodigo.get(r.codigo);
        if (filtroActivo === "ayudante") {
          if (info?.estado !== "aprobado") return false;
          const proy = ramoModoAyudante(r, incluirLabAyudante);
          if (proy.secciones.length === 0) return false;
        } else if (filtroActivo === "disponibles") {
          const permitidoPorCondicional = modoCondicional && info?.estado === "bloqueado";
          if (
            info &&
            info.estado !== "disponible" &&
            info.estado !== "electivo" &&
            info.estado !== "cursando" &&
            !permitidoPorCondicional
          ) {
            return false;
          }
        } else if (filtroActivo === "electivos") {
          if (!info?.esElectivo && !info?.esTitulacion) return false;
        }
        if (!q) return true;
        const textoProfs = r.secciones
          .flatMap((s) => [s.profesor, ...s.bloques.map((b) => b.profesor ?? "")])
          .join(" ");
        return normalizarTexto(`${r.codigo} ${r.nombre} ${textoProfs}`).includes(q);
      })
      .map((r) => (filtroActivo === "ayudante" ? ramoModoAyudante(r, incluirLabAyudante) : r));
  }, [oferta.ramos, infoPorCodigo, filtroActivo, busqueda, modoCondicional, incluirLabAyudante]);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* ── Tarjeta de ramos seleccionados + carga inteligente ── */}
      <section className="card min-w-0 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[14.5px] font-bold text-fg">
              Mis ramos ({ramosSeleccionados.length})
            </h2>
            <p className="text-[12px] text-fg-3 tabular">
              <strong
                className={
                  excedeSobrecarga
                    ? "text-danger"
                    : enSobrecarga
                      ? "text-warn"
                      : "text-fg"
                }
              >
                {totalCreditos}
              </strong>{" "}
              / {maxCreditos} cr
              {modoCondicional && (
                <span className="ml-1 font-semibold text-warn">
                  (sobrecarga hasta {maxCreditosSobrecarga} cr)
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Boton
              variante="suave"
              tamano="sm"
              icono={<Sparkles className="size-3.5" />}
              onClick={onCargarRecomendados}
              title="Carga automáticamente los ramos de tu próximo semestre planificado"
            >
              Próximo sem.
            </Boton>
            {ramosSeleccionados.length > 0 && (
              <button
                type="button"
                onClick={onLimpiarSeleccion}
                title="Quitar todos los ramos"
                aria-label="Quitar todos los ramos"
                className="grid size-8 place-items-center rounded-full text-fg-3 hover:bg-danger-soft hover:text-danger"
              >
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        </div>

        {/* Barra de créditos */}
        <div
          role="progressbar"
          aria-label="Créditos seleccionados"
          aria-valuenow={totalCreditos}
          aria-valuemin={0}
          aria-valuemax={topeActivo}
          className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
        >
          <div
            className={cx(
              "h-full rounded-full transition-all duration-300",
              excedeSobrecarga ? "bg-danger" : enSobrecarga ? "bg-warn" : "bg-accent",
            )}
            style={{ width: `${pctCreditos}%` }}
          />
        </div>
        {excedeSobrecarga ? (
          <p className="mt-1.5 flex items-center gap-1 text-[11.5px] font-semibold text-danger">
            <AlertTriangle className="size-3.5 shrink-0" />
            Supera el tope máximo de sobrecarga ({maxCreditosSobrecarga} créditos).
          </p>
        ) : enSobrecarga ? (
          <p className="mt-1.5 flex items-center gap-1 text-[11.5px] font-semibold text-warn">
            <AlertTriangle className="size-3.5 shrink-0" />
            Sobrecarga (&gt;{maxCreditos} cr., +{totalCreditos - maxCreditos} cr): requiere solicitud a Dirección de Escuela (Art. 16 Regl. Pregrado UDP · tope ref. {maxCreditosSobrecarga} cr).
          </p>
        ) : excedeCreditos ? (
          <p className="mt-1.5 flex items-center gap-1 text-[11.5px] font-semibold text-danger">
            <AlertTriangle className="size-3.5 shrink-0" />
            Superas el tope regular de {maxCreditos} créditos (Art. 16 Regl. Pregrado UDP: requiere solicitud de sobrecarga).
          </p>
        ) : null}

        {/* Toggle Permitir ramos bloqueados y sobrecarga + Modo Ayudante */}
        <div className="mt-2.5 space-y-2 rounded-2xl border border-line bg-surface-2/60 px-3 py-2">
          <Interruptor
            checked={modoCondicional}
            onChange={onToggleModoCondicional}
            etiqueta="Permitir ramos bloqueados y sobrecarga"
            descripcion={`Habilita ramos con requisito pendiente (requiere solicitud) y sube el tope visual a ${maxCreditosSobrecarga} cr.`}
          />
          <div className="border-t border-line/70 pt-2">
            <Interruptor
              checked={modoAyudante}
              onChange={(v) => {
                onToggleModoAyudante(v);
                if (v) setFiltroCat("ayudante");
              }}
              etiqueta="Modo Ayudante (postular a ayudantías)"
              descripcion="Agrega ramos aprobados mostrando sus ayudantías y si la cátedra topa con tus clases."
            />
            {modoAyudante && (
              <div className="mt-2 space-y-2 border-t border-line/60 pt-2">
                <Interruptor
                  checked={incluirLabAyudante}
                  onChange={onToggleIncluirLabAyudante}
                  etiqueta="Incluir laboratorios"
                  descripcion="Para postulaciones a ayudantía de laboratorio."
                />
                {aprobadosEnOfertaCount === 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warn-soft px-2.5 py-2 text-[11.5px] font-semibold text-warn">
                    <span>Marca tus ramos aprobados en Mi malla para postular como ayudante.</span>
                    <Boton variante="secundario" tamano="sm" onClick={onIrAMalla}>
                      Ir a Mi malla
                    </Boton>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Lista de ramos seleccionados */}
        {ramosSeleccionados.length === 0 ? (
          <p className="mt-3 rounded-2xl bg-surface-2/80 px-3 py-3 text-center text-[12.5px] text-fg-2">
            Agrega ramos del catálogo de abajo o usa <strong>Próximo sem.</strong> para comenzar.
          </p>
        ) : (
          <>
            <p className="mt-2.5 text-[11.5px] text-fg-3">
              Toca un ramo para fijar o excluir secciones.
            </p>
            <ul className="mt-2 space-y-2">
            {ramosSeleccionados.map(({ ramo, esAyudante }) => {
              const color = colorDeRamo(codigosCombinados, ramo.codigo);
              const info = infoPorCodigo.get(ramo.codigo);
              const expandido = ramoExpandido === ramo.codigo;
              const fija = filtros.seccionesFijas[ramo.codigo];
              const elegibles = esAyudante
                ? filtrarSeccionesRamo(ramo, {
                    ...filtros,
                    soloConVacantes: false,
                    bloquesBloqueados: [],
                    diasBloqueados: [],
                    desdeBloque: null,
                    hastaBloque: null,
                    presets: [],
                    seccionesFijas: {},
                    paquetesExcluidos: [],
                  })
                : filtrarSeccionesRamo(ramo, {
                    ...filtros,
                    seccionesFijas: {},
                    paquetesExcluidos: [],
                  });
              const excluidosSet = new Set(filtros.paquetesExcluidos);
              const elegidaManual = seleccionManual[ramo.codigo];
              const paqsAyudSeleccionados = esAyudante ? (ayudantiasPaquetes[ramo.codigo] ?? []) : [];
              const paqsAyudSet = new Set(paqsAyudSeleccionados);
              const seccionesRegularesManuales = seccionesManualesActivas.filter(
                (s) => !s.esPostulacionAyudante,
              );
              const tieneAyudantia = !esAyudante && ramo.secciones.some((s) =>
                s.bloques.some((b) => b.tipo === "ayudantia" || b.tipo === "ayudantia_opcional"),
              );
              const ayudIgnorada =
                !esAyudante &&
                (Boolean(filtros.ignorarAyudantias) ||
                  Boolean(filtros.ignorarAyudantiasRamos?.includes(ramo.codigo)));

              return (
                <li
                  key={ramo.codigo}
                  className="overflow-hidden rounded-2xl border border-line bg-surface-2/40"
                >
                  <div className="flex items-center gap-2 px-3 py-2">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      aria-expanded={expandido}
                      aria-controls={`secciones-${ramo.codigo}`}
                      onClick={() => onExpandirRamo(expandido ? null : ramo.codigo)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[12px] font-extrabold text-fg">
                          {ramo.codigo}
                        </span>
                        {esAyudante ? (
                          <>
                            <span className="inline-flex items-center rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-bold text-accent">
                              Ayudante
                            </span>
                            <span
                              className={cx(
                                "inline-flex items-center rounded-full px-1.5 py-px text-[10px] font-bold tabular",
                                paqsAyudSeleccionados.length > 0
                                  ? "bg-surface-2 text-fg-2"
                                  : "bg-warn-soft text-warn",
                              )}
                            >
                              {paqsAyudSeleccionados.length > 0
                                ? `${paqsAyudSeleccionados.length} ${paqsAyudSeleccionados.length === 1 ? "sec." : "secs."}`
                                : "Sin sec."}
                            </span>
                          </>
                        ) : (
                          <span className="text-[11px] font-semibold text-fg-3 tabular">
                            {ramo.creditos} cr
                          </span>
                        )}
                        {fija && modo === "auto" && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-bold text-accent">
                            <Lock className="size-2.5" /> Fija
                          </span>
                        )}
                        {tieneAyudantia && ayudIgnorada && (
                          <span className="inline-flex items-center rounded-full bg-surface-2 px-1.5 py-px text-[10px] font-semibold text-fg-3">
                            Sin ayud.
                          </span>
                        )}
                        {!esAyudante && info?.estado === "bloqueado" && (
                          <span
                            title={info.detalle}
                            className="inline-flex items-center gap-0.5 rounded-full bg-warn-soft px-1.5 py-px text-[10px] font-bold text-warn"
                          >
                            <AlertTriangle className="size-2.5" /> Condicional · requiere levantamiento (Dir. Escuela)
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[12.5px] font-semibold text-fg-2">{ramo.nombre}</p>
                    </button>

                    <button
                      type="button"
                      aria-expanded={expandido}
                      aria-controls={`secciones-${ramo.codigo}`}
                      onClick={() => onExpandirRamo(expandido ? null : ramo.codigo)}
                      aria-label={expandido ? `Ocultar secciones de ${ramo.nombre}` : `Ver secciones de ${ramo.nombre}`}
                      className="grid size-9 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-surface hover:text-fg"
                    >
                      {expandido ? <ChevronUp aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => (esAyudante ? onToggleAyudantia(ramo.codigo) : onToggleRamo(ramo.codigo))}
                      aria-label={`Quitar ${ramo.nombre}`}
                      className="grid size-9 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-danger-soft hover:text-danger"
                    >
                      <X aria-hidden="true" className="size-4" />
                    </button>
                  </div>

                  {/* Panel expandido: secciones (fijar/excluir en auto, o elegir en manual) */}
                  {expandido && (
                    <div id={`secciones-${ramo.codigo}`} className="border-t border-line bg-surface px-2.5 py-2">
                      {tieneAyudantia && (
                        <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/60 px-2.5 py-1.5">
                          <span className="text-[11.5px] font-semibold text-fg-2">
                            Quitar ayudantía (en gris en grilla)
                          </span>
                          <button
                            type="button"
                            aria-pressed={ayudIgnorada}
                            disabled={Boolean(filtros.ignorarAyudantias)}
                            onClick={() => onToggleIgnorarAyudantiaRamo(ramo.codigo)}
                            className={cx(
                              "min-h-7 shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-colors disabled:opacity-60",
                              ayudIgnorada
                                ? "bg-fg-3/20 text-fg"
                                : "bg-surface text-fg-2 hover:text-fg",
                            )}
                          >
                            {filtros.ignorarAyudantias
                              ? "Global activo"
                              : ayudIgnorada
                                ? "Quitada"
                                : "Quitar"}
                          </button>
                        </div>
                      )}
                      {esAyudante && (
                        <p className="mb-2 rounded-xl bg-accent-soft/60 px-2.5 py-1.5 text-[11px] font-medium text-fg-2">
                          Marca una o más secciones a las que postulas. Se permiten topes (se mostrarán con alerta en la grilla).
                        </p>
                      )}
                      {info?.detalle && !esAyudante && (
                        <p className="mb-2 rounded-xl bg-surface-2 px-2.5 py-1.5 text-[11.5px] text-fg-2">
                          {info.detalle}
                        </p>
                      )}
                      {elegibles.length === 0 ? (
                        <p className="py-2 text-center text-[12px] text-warn">
                          Ninguna sección pasa los filtros actuales (sede, bloqueos o vacantes).
                        </p>
                      ) : (
                        <div className="max-h-[240px] space-y-1.5 overflow-y-auto pr-0.5">
                          {elegibles.map((sec) => {
                            const esFija = fija === sec.paquete;
                            const excluida = excluidosSet.has(sec.paquete);
                            const esManualActiva = elegidaManual === sec.paquete;
                            const esAyudMarcada = esAyudante && paqsAyudSet.has(sec.paquete);
                            const profLab = profesorLabDeSeccion(sec.bloques);
                            const topeManual =
                              !esAyudante && modo === "manual"
                                ? verificarTopeSeccion(
                                    seccionesRegularesManuales,
                                    sec,
                                    filtros.ignorarAyudantiaOpcional,
                                    Boolean(filtros.ignorarAyudantias),
                                    filtros.ignorarAyudantiasRamos,
                                  )
                                : { tope: false };
                            const topeAyudante = esAyudante
                              ? verificarTopeSeccion(
                                  seccionesActivas,
                                  sec,
                                  filtros.ignorarAyudantiaOpcional,
                                  Boolean(filtros.ignorarAyudantias),
                                  filtros.ignorarAyudantiasRamos,
                                )
                              : { tope: false };

                            if (esAyudante) {
                              return (
                                <button
                                  key={sec.paquete}
                                  type="button"
                                  role="checkbox"
                                  aria-checked={esAyudMarcada}
                                  aria-label={`${sec.seccion} de ${ramo.nombre} (${sec.paquete})`}
                                  onMouseEnter={() => onHoverSeccion(sec)}
                                  onMouseLeave={() => onHoverSeccion(null)}
                                  onClick={() => onTogglePaqueteAyudantia(ramo.codigo, sec.paquete)}
                                  className={cx(
                                    "flex w-full items-start gap-2.5 rounded-xl border px-2.5 py-2 text-left text-[11.5px] transition-colors",
                                    esAyudMarcada
                                      ? topeAyudante.tope
                                        ? "border-warn bg-warn-soft/40"
                                        : "border-accent bg-accent-soft/80"
                                      : "border-line bg-surface hover:border-line-strong",
                                  )}
                                >
                                  <span
                                    aria-hidden="true"
                                    className={cx(
                                      "mt-0.5 grid size-4 shrink-0 place-items-center rounded border transition-colors",
                                      esAyudMarcada
                                        ? topeAyudante.tope
                                          ? "border-warn bg-warn text-white"
                                          : "border-accent bg-accent text-accent-fg"
                                        : "border-line-strong bg-surface",
                                    )}
                                  >
                                    {esAyudMarcada && <Check className="size-3" />}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-bold text-fg">{sec.seccion}</span>
                                      <span className="font-mono text-[10.5px] text-fg-3">
                                        {sec.paquete}
                                      </span>
                                      {sec.sede !== "S-SANTIAGO" && (
                                        <span className="rounded-full bg-warn-soft px-1.5 py-px text-[9.5px] font-bold text-warn">
                                          {sec.sede.replace("S-", "")}
                                        </span>
                                      )}
                                    </div>
                                    <p className="truncate text-[11px] text-fg-2">
                                      {sec.profesor || "Docente por definir"}
                                    </p>
                                    <p className="truncate font-mono text-[10px] text-fg-3">
                                      Ayud.: {resumenBloques(sec.bloques)}
                                    </p>
                                    {sec.bloquesCatedraRef && sec.bloquesCatedraRef.length > 0 && (
                                      <p className="truncate font-mono text-[10px] text-fg-3/80">
                                        Cát. ref.: {resumenBloques(sec.bloquesCatedraRef)}
                                      </p>
                                    )}
                                    {topeAyudante.tope && (
                                      <p className="mt-0.5 flex items-center gap-1 text-[10.5px] font-semibold text-warn">
                                        <AlertTriangle aria-hidden="true" className="size-3 shrink-0" />
                                        <span>
                                          Tope con {topeAyudante.con?.codigo}
                                          {topeAyudante.dia && topeAyudante.bloque
                                            ? ` (${topeAyudante.dia}-${topeAyudante.bloque})`
                                            : ""}
                                          {" · permitido"}
                                        </span>
                                      </p>
                                    )}
                                  </div>
                                </button>
                              );
                            }

                            return (
                              <div
                                key={sec.paquete}
                                onMouseEnter={() => onHoverSeccion(sec)}
                                onMouseLeave={() => onHoverSeccion(null)}
                                className={cx(
                                  "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[11.5px] transition-colors sm:flex-nowrap",
                                  modo === "manual" && esManualActiva
                                    ? "border-accent bg-accent-soft"
                                    : esFija
                                      ? "border-accent bg-accent-soft/70"
                                      : excluida
                                        ? "border-line bg-surface-2/60 opacity-55"
                                        : "border-line bg-surface hover:border-line-strong",
                                )}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-bold text-fg">{sec.seccion}</span>
                                    <span className="font-mono text-[10.5px] text-fg-3">
                                      {sec.paquete}
                                    </span>
                                    <span
                                      className={cx(
                                        "rounded-full px-1.5 py-px text-[10px] font-semibold tabular",
                                        sec.vacantes > 0
                                          ? "bg-ok-soft text-ok"
                                          : "bg-surface-2 text-fg-3",
                                      )}
                                    >
                                      {sec.vacantes} vac.
                                    </span>
                                    {sec.sede !== "S-SANTIAGO" && (
                                      <span className="rounded-full bg-warn-soft px-1.5 py-px text-[9.5px] font-bold text-warn">
                                        {sec.sede.replace("S-", "")}
                                      </span>
                                    )}
                                  </div>
                                  <p className="truncate text-[11px] text-fg-2">
                                    {sec.profesor || "Docente por definir"}
                                    {profLab ? ` · Lab: ${profLab}` : ""}
                                  </p>
                                  <p className="truncate font-mono text-[10px] text-fg-3">
                                    {resumenBloques(sec.bloques)}
                                  </p>
                                  {modo === "manual" && topeManual.tope && (
                                    <p className="mt-0.5 text-[10.5px] font-semibold text-danger">
                                      Tope con {topeManual.con?.codigo} ({topeManual.dia}-{topeManual.bloque})
                                    </p>
                                  )}
                                </div>

                                {modo === "auto" ? (
                                  <div className="flex shrink-0 items-center gap-1">
                                    <button
                                      type="button"
                                      aria-pressed={esFija}
                                      onClick={() => onFijarSeccion(ramo.codigo, esFija ? null : sec.paquete)}
                                      title={esFija ? "Quitar fijación" : "Fijar esta sección"}
                                      aria-label={esFija ? `Quitar fijación de ${sec.seccion}` : `Fijar ${sec.seccion}`}
                                      className={cx(
                                        "grid size-9 place-items-center rounded-lg transition-colors",
                                        esFija
                                          ? "bg-accent text-accent-fg"
                                          : "text-fg-3 hover:bg-surface-2 hover:text-fg",
                                      )}
                                    >
                                      {esFija ? <Lock aria-hidden="true" className="size-3.5" /> : <Unlock aria-hidden="true" className="size-3.5" />}
                                    </button>
                                    <button
                                      type="button"
                                      aria-pressed={excluida}
                                      onClick={() => onToggleExcluirPaquete(sec.paquete)}
                                      title={excluida ? "Volver a incluir" : "Excluir esta sección"}
                                      aria-label={excluida ? `Volver a incluir ${sec.seccion}` : `Excluir ${sec.seccion}`}
                                      className={cx(
                                        "grid size-9 place-items-center rounded-lg transition-colors",
                                        excluida
                                          ? "bg-danger-soft text-danger"
                                          : "text-fg-3 hover:bg-danger-soft hover:text-danger",
                                      )}
                                    >
                                      <Ban aria-hidden="true" className="size-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={topeManual.tope}
                                    aria-pressed={esManualActiva}
                                    aria-label={esManualActiva ? `${sec.seccion} de ${ramo.nombre} seleccionada` : `Elegir ${sec.seccion} de ${ramo.nombre}`}
                                    onClick={() => onElegirSeccionManual(ramo.codigo, sec.paquete)}
                                    className={cx(
                                      "min-h-8 shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-40",
                                      esManualActiva
                                        ? "bg-accent text-accent-fg"
                                        : "bg-surface-2 text-fg hover:bg-accent-soft hover:text-accent",
                                    )}
                                  >
                                    {esManualActiva ? "Activa" : "Elegir"}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
            </ul>
          </>
        )}
      </section>

      {/* ── Catálogo de la oferta académica ── */}
      <section className="card flex min-w-0 flex-col p-4" aria-labelledby="catalogo-horarios-titulo">
        <h2 id="catalogo-horarios-titulo" className="sr-only">Catálogo de asignaturas</h2>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-3" />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar ramo, código o profesor…"
            aria-label="Buscar asignatura en la oferta"
            className="input pl-9"
          />
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Filtrar catálogo">
          {(
            [
              ...(modoAyudante ? ([["ayudante", "Aprobados (ayudantía)"]] as const) : []),
              ["disponibles", "Puedo tomar"],
              ["electivos", "Electivos / Tit."],
              ["todos", `Todos (${oferta.ramos.length})`],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              aria-pressed={filtroActivo === val}
              onClick={() => setFiltroCat(val)}
              className={cx(
                "min-h-8 rounded-full px-3 py-1 text-[12px] font-semibold transition-colors",
                filtroActivo === val
                  ? "bg-accent text-accent-fg"
                  : "bg-surface-2 text-fg-2 hover:text-fg",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <p role="status" aria-live="polite" className="sr-only">
          {catalogoFiltrado.length} {catalogoFiltrado.length === 1 ? "asignatura mostrada" : "asignaturas mostradas"}
        </p>

        <ul className="mt-3 max-h-[420px] space-y-1.5 overflow-y-auto pr-0.5 lg:max-h-[460px]">
          {catalogoFiltrado.length === 0 ? (
            <li className="py-8 text-center text-[12.5px] text-fg-3">
              {filtroActivo === "ayudante"
                ? "No hay ramos aprobados con bloques de ayudantía en esta oferta."
                : "No hay ramos que coincidan con tu búsqueda."}
            </li>
          ) : (
            catalogoFiltrado.map((ramo) => {
              const esVistaAyud = filtroActivo === "ayudante";
              const elegido = esVistaAyud ? ayudSet.has(ramo.codigo) : selSet.has(ramo.codigo);
              const info = infoPorCodigo.get(ramo.codigo);
              const secsElegibles = filtrarSeccionesRamo(ramo, {
                ...filtros,
                seccionesFijas: {},
                paquetesExcluidos: [],
                bloquesBloqueados: [],
              });
              const nSec = secsElegibles.length;
              const diasRamo = new Set<DiaSemana>();
              for (const sec of secsElegibles) {
                for (const ev of sec.bloques) diasRamo.add(ev.dia);
              }

              return (
                <li key={ramo.codigo}>
                  <button
                    type="button"
                    aria-pressed={elegido}
                    onClick={() => (esVistaAyud ? onToggleAyudantia(ramo.codigo) : onToggleRamo(ramo.codigo))}
                    title={info?.detalle}
                    className={cx(
                      "flex w-full items-start gap-2.5 rounded-2xl border px-3 py-2 text-left transition-colors",
                      elegido
                        ? "border-accent bg-accent-soft/75"
                        : "border-line bg-surface hover:border-line-strong hover:bg-surface-2/50",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cx(
                        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition-colors",
                        elegido
                          ? "border-accent bg-accent text-accent-fg"
                          : "border-line-strong text-transparent",
                      )}
                    >
                      {elegido ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[12px] font-extrabold text-fg">
                            {ramo.codigo}
                          </span>
                          <span className="text-[11px] font-semibold text-fg-3 tabular">
                            {esVistaAyud ? `${nSec} ayud.` : `${ramo.creditos} cr · ${nSec} sec.`}
                          </span>
                          {info && !esVistaAyud && (
                            <Insignia tono={tonoEstado(info)} className="text-[10px] py-0 px-1.5">
                              {info.estado === "bloqueado" && modoCondicional
                                ? "Condicional · levantamiento"
                                : info.etiqueta}
                            </Insignia>
                          )}
                          {esVistaAyud && (
                            <Insignia tono="acento" className="text-[10px] py-0 px-1.5">
                              Postular ayud.
                            </Insignia>
                          )}
                        </div>
                        <PuntosDiasLV dias={diasRamo} />
                      </div>
                      <p className="mt-0.5 text-[12.5px] leading-snug font-semibold text-fg">
                        {ramo.nombre}
                      </p>
                      {!esVistaAyud && info?.estado === "bloqueado" && info.detalle && (
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-warn">{info.detalle}</p>
                      )}
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </section>
    </div>
  );
}
