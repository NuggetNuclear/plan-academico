import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  RotateCcw,
  Undo2,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { textoPaquetesParaCopiar } from "../../core/horarios/exportar";
import {
  filtrarSeccionesRamo,
  generarHorarios,
} from "../../core/horarios/motor";
import {
  BLOQUES_UDP,
  DIAS_SEMANA,
  type BloqueEvento,
  type FiltrosGenerador,
  type HorarioGenerado,
  type RamoOferta,
  type SeccionOferta,
} from "../../core/horarios/types";
import { toast } from "../../store/ui";
import { Aviso, Boton, Insignia, cx } from "../../ui/primitives";
import { TutorialGuia, type PasoTutorial } from "../../ui/TutorialGuia";
import { colorDeRamo, profesorLabDeSeccion, resumenBloques } from "./colores";

const PASOS_SIMULAR_TOMA: PasoTutorial[] = [
  {
    titulo: "Define tu orden de prioridad",
    descripcion:
      "Usa las flechas en la barra superior para poner primero los ramos más críticos o con menos secciones disponibles.",
  },
  {
    titulo: "Inscribe ramo por ramo",
    descripcion:
      "Elige la mejor sección del ramo activo, copia su código de paquete y presiona «Inscribir» para avanzar al siguiente.",
  },
  {
    titulo: "Marca «Sin cupo» si una sección se llena",
    descripcion:
      "Si en el portal UDP una sección se queda sin vacantes, presiona «Sin cupo» y el horario se recalculará al instante con las opciones compatibles.",
  },
  {
    titulo: "Aplica tu horario final",
    descripcion:
      "Al inscribir todos los ramos, presiona «Aplicar a mi horario» o copia todos los códigos de paquete de una vez.",
  },
];

interface Props {
  ramosSeleccionados: RamoOferta[];
  codigosOrden: string[];
  filtros: FiltrosGenerador;
  periodo: string;
  onAplicarHorario: (seleccion: Record<string, string>) => void;
  onToggleIgnorarAyudantiaRamo: (codigo: string) => void;
}

interface OpcionSeccionSim {
  sec: SeccionOferta;
  variaciones: HorarioGenerado[];
  mejor: HorarioGenerado | null;
  sinCupo: boolean;
}

interface MiniGrillaProps {
  secciones: SeccionOferta[];
  codigosOrden: string[];
  codigoResaltado?: string;
  inscritosSet: Set<string>;
  ignorarAyudantiaOpcional: boolean;
  ignorarAyudantias: boolean;
  ignorarAyudantiasRamos: Set<string>;
  compacta?: boolean;
}

/**
 * Vista previa miniatura tipo "foto" del horario: solo bloques de color sin texto,
 * resaltando el ramo activo y atenuando ayudantías ignoradas en gris.
 */
function MiniGrillaColor({
  secciones,
  codigosOrden,
  codigoResaltado,
  inscritosSet,
  ignorarAyudantiaOpcional,
  ignorarAyudantias,
  ignorarAyudantiasRamos,
  compacta = false,
}: MiniGrillaProps) {
  const { mapa, usaSabado, usaTarde } = useMemo(() => {
    const m = new Map<string, { codigo: string; color: string; gris: boolean; resaltado: boolean; inscrito: boolean }>();
    let sab = false;
    let tarde = false;

    const esGris = (codigo: string, tipo: BloqueEvento["tipo"]) =>
      ((ignorarAyudantias || ignorarAyudantiasRamos.has(codigo)) &&
        (tipo === "ayudantia" || tipo === "ayudantia_opcional")) ||
      (ignorarAyudantiaOpcional && tipo === "ayudantia_opcional");

    for (const sec of secciones) {
      const color = colorDeRamo(codigosOrden, sec.codigo);
      const resaltado = sec.codigo === codigoResaltado;
      const inscrito = inscritosSet.has(sec.codigo);
      for (const ev of sec.bloques) {
        if (ev.dia === "SA") sab = true;
        if (ev.bloque === "H" || ev.bloque === "I") tarde = true;
        const k = `${ev.dia}-${ev.bloque}`;
        const gris = esGris(sec.codigo, ev.tipo);
        const prev = m.get(k);
        // Si dos bloques comparten celda (ej. ayudantía ignorada + cátedra activa), priorizar el activo/resaltado
        if (!prev || (prev.gris && !gris) || (!prev.resaltado && resaltado && !gris)) {
          m.set(k, { codigo: sec.codigo, color, gris, resaltado, inscrito });
        }
      }
    }
    return { mapa: m, usaSabado: sab, usaTarde: tarde };
  }, [
    secciones,
    codigosOrden,
    codigoResaltado,
    inscritosSet,
    ignorarAyudantiaOpcional,
    ignorarAyudantias,
    ignorarAyudantiasRamos,
  ]);

  const dias = usaSabado ? DIAS_SEMANA : DIAS_SEMANA.slice(0, 5);
  const bloques = usaTarde ? BLOQUES_UDP : BLOQUES_UDP.slice(0, 7);

  return (
    <div
      aria-hidden="true"
      className={cx(
        "grid gap-[2px] rounded-lg bg-surface-2/80 p-1.5",
        usaSabado ? "grid-cols-6" : "grid-cols-5",
      )}
    >
      {bloques.map((b) =>
        dias.map((d) => {
          const item = mapa.get(`${d.id}-${b.id}`);
          if (!item) {
            return (
              <span
                key={`${d.id}-${b.id}`}
                className={cx(
                  "rounded-[3px] bg-surface/70",
                  compacta ? "h-1.5" : "h-2.5",
                )}
              />
            );
          }
          if (item.gris) {
            return (
              <span
                key={`${d.id}-${b.id}`}
                className={cx(
                  "rounded-[3px] border border-dashed border-fg-3/45 bg-fg-3/20",
                  compacta ? "h-1.5" : "h-2.5",
                )}
              />
            );
          }
          return (
            <span
              key={`${d.id}-${b.id}`}
              style={{
                backgroundColor: item.color,
                opacity: item.resaltado ? 1 : item.inscrito ? 0.82 : 0.45,
              }}
              className={cx(
                "rounded-[3px] transition-opacity",
                compacta ? "h-1.5" : "h-2.5",
                item.resaltado && "ring-1 ring-white/85 dark:ring-white/90",
              )}
            />
          );
        }),
      )}
    </div>
  );
}

export function SimularToma({
  ramosSeleccionados,
  codigosOrden,
  filtros,
  periodo,
  onAplicarHorario,
  onToggleIgnorarAyudantiaRamo,
}: Props) {
  const ramosPorCodigo = useMemo(
    () => new Map(ramosSeleccionados.map((r) => [r.codigo, r])),
    [ramosSeleccionados],
  );

  // Orden de prioridad por defecto: ramos con menos secciones elegibles primero (más restrictivos)
  const [ordenPrioridad, setOrdenPrioridad] = useState<string[]>(() =>
    [...ramosSeleccionados]
      .sort((a, b) => filtrarSeccionesRamo(a, filtros).length - filtrarSeccionesRamo(b, filtros).length)
      .map((r) => r.codigo),
  );
  const [inscritos, setInscritos] = useState<Record<string, string>>({});
  const [sinCupo, setSinCupo] = useState<string[]>([]);
  const [paqueteElegido, setPaqueteElegido] = useState<string | null>(null);
  const [variacionIdx, setVariacionIdx] = useState(0);
  const [animandoSalida, setAnimandoSalida] = useState(false);
  const [copiadoPaq, setCopiadoPaq] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  // Sincronizar si el usuario agrega o quita ramos en el selector izquierdo
  useEffect(() => {
    const validos = new Set(ramosSeleccionados.map((r) => r.codigo));
    setOrdenPrioridad((prev) => {
      const filtrados = prev.filter((c) => validos.has(c));
      const existentes = new Set(filtrados);
      const nuevos = ramosSeleccionados
        .map((r) => r.codigo)
        .filter((c) => !existentes.has(c));
      return [...filtrados, ...nuevos];
    });
    setInscritos((prev) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (validos.has(k)) next[k] = v;
      }
      return next;
    });
  }, [ramosSeleccionados]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const inscritosSet = useMemo(() => new Set(Object.keys(inscritos)), [inscritos]);
  const sinCupoSet = useMemo(() => new Set(sinCupo), [sinCupo]);
  const ignRamosSet = useMemo(
    () => new Set(filtros.ignorarAyudantiasRamos ?? []),
    [filtros.ignorarAyudantiasRamos],
  );

  // Ramo activo actual (primero en prioridad que aún no está inscrito)
  const codigoActual = useMemo(
    () => ordenPrioridad.find((c) => !inscritosSet.has(c)) ?? null,
    [ordenPrioridad, inscritosSet],
  );
  const ramoActual = codigoActual ? ramosPorCodigo.get(codigoActual) ?? null : null;

  // Generar todas las combinaciones válidas fijando los ramos ya inscritos y excluyendo "sin cupo"
  const filtrosSim = useMemo<FiltrosGenerador>(
    () => ({
      ...filtros,
      seccionesFijas: { ...filtros.seccionesFijas, ...inscritos },
      paquetesExcluidos: [...new Set([...filtros.paquetesExcluidos, ...sinCupo])],
    }),
    [filtros, inscritos, sinCupo],
  );

  const resultadoSim = useMemo(() => {
    if (!ramosSeleccionados.length) return { horarios: [], totalEncontrados: 0, truncado: false };
    return generarHorarios(ramosSeleccionados, filtrosSim, 300);
  }, [ramosSeleccionados, filtrosSim]);

  // Opciones de sección para el ramo actual, ordenadas por puntaje / similitud a preferencias
  const opcionesActuales = useMemo<OpcionSeccionSim[]>(() => {
    if (!ramoActual) return [];
    const baseElegibles = filtrarSeccionesRamo(ramoActual, {
      ...filtros,
      seccionesFijas: {},
      paquetesExcluidos: filtros.paquetesExcluidos,
    });
    const porPaquete = new Map<string, HorarioGenerado[]>();
    for (const h of resultadoSim.horarios) {
      const sec = h.secciones.find((s) => s.codigo === ramoActual.codigo);
      if (!sec) continue;
      const arr = porPaquete.get(sec.paquete) ?? [];
      arr.push(h);
      porPaquete.set(sec.paquete, arr);
    }

    const lista: OpcionSeccionSim[] = baseElegibles.map((sec) => {
      const marcadaSinCupo = sinCupoSet.has(sec.paquete);
      const variaciones = marcadaSinCupo ? [] : (porPaquete.get(sec.paquete) ?? []);
      return {
        sec,
        variaciones,
        mejor: variaciones[0] ?? null,
        sinCupo: marcadaSinCupo,
      };
    });

    lista.sort((a, b) => {
      if (a.sinCupo !== b.sinCupo) return a.sinCupo ? 1 : -1;
      const aOk = a.mejor !== null;
      const bOk = b.mejor !== null;
      if (aOk !== bOk) return aOk ? -1 : 1;
      if (a.mejor && b.mejor) {
        return (
          a.mejor.metricas.penalizacion - b.mejor.metricas.penalizacion ||
          a.mejor.metricas.ventanas - b.mejor.metricas.ventanas ||
          b.variaciones.length - a.variaciones.length
        );
      }
      return b.sec.vacantes - a.sec.vacantes;
    });

    return lista;
  }, [ramoActual, filtros, resultadoSim.horarios, sinCupoSet]);

  // Seleccionar automáticamente la mejor sección disponible al cambiar de ramo o marcar "sin cupo"
  const opcionActiva = useMemo(() => {
    if (!opcionesActuales.length) return null;
    const encontrada = opcionesActuales.find(
      (o) => o.sec.paquete === paqueteElegido && !o.sinCupo && o.variaciones.length > 0,
    );
    if (encontrada) return encontrada;
    return opcionesActuales.find((o) => !o.sinCupo && o.variaciones.length > 0) ?? opcionesActuales[0];
  }, [opcionesActuales, paqueteElegido]);

  useEffect(() => {
    setVariacionIdx(0);
  }, [codigoActual, opcionActiva?.sec.paquete]);

  const variacionesVisibles = useMemo(
    () => (opcionActiva?.variaciones ?? []).slice(0, 12),
    [opcionActiva],
  );
  const variacionSegura =
    variacionesVisibles.length > 0 ? Math.min(variacionIdx, variacionesVisibles.length - 1) : 0;

  // Secciones finales cuando todos los ramos están inscritos
  const seccionesInscritas = useMemo(() => {
    const res: SeccionOferta[] = [];
    for (const cod of ordenPrioridad) {
      const paq = inscritos[cod];
      const r = ramosPorCodigo.get(cod);
      const sec = r?.secciones.find((s) => s.paquete === paq);
      if (sec) res.push(sec);
    }
    return res;
  }, [ordenPrioridad, inscritos, ramosPorCodigo]);

  const moverPrioridad = (codigo: string, delta: -1 | 1) => {
    setOrdenPrioridad((prev) => {
      const i = prev.indexOf(codigo);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      // No mover por encima de ramos ya inscritos
      if (inscritosSet.has(prev[j])) return prev;
      const copia = prev.slice();
      const tmp = copia[i];
      copia[i] = copia[j];
      copia[j] = tmp;
      return copia;
    });
  };

  const toggleSinCupo = (paquete: string) => {
    setSinCupo((prev) =>
      prev.includes(paquete) ? prev.filter((p) => p !== paquete) : [...prev, paquete],
    );
  };

  const inscribirActual = (paquete: string) => {
    if (!ramoActual || animandoSalida) return;
    setAnimandoSalida(true);
    timerRef.current = window.setTimeout(() => {
      setInscritos((prev) => ({ ...prev, [ramoActual.codigo]: paquete }));
      setPaqueteElegido(null);
      setVariacionIdx(0);
      setAnimandoSalida(false);
    }, 230);
  };

  const deshacerInscripcion = (codigo: string) => {
    setInscritos((prev) => {
      const copia = { ...prev };
      delete copia[codigo];
      return copia;
    });
    setPaqueteElegido(null);
  };

  const reiniciarSimulacion = () => {
    setInscritos({});
    setSinCupo([]);
    setPaqueteElegido(null);
    setVariacionIdx(0);
    setAnimandoSalida(false);
  };

  const copiarPaquete = async (paquete: string) => {
    try {
      await navigator.clipboard.writeText(paquete);
      setCopiadoPaq(paquete);
      toast(`Paquete ${paquete} copiado`);
      setTimeout(() => setCopiadoPaq((p) => (p === paquete ? null : p)), 1600);
    } catch {
      toast("No se pudo copiar automáticamente", "error");
    }
  };

  const copiarTodos = async () => {
    const txt = textoPaquetesParaCopiar(seccionesInscritas, periodo);
    try {
      await navigator.clipboard.writeText(txt);
      toast("Todos los paquetes copiados al portapapeles");
    } catch {
      toast("No se pudo copiar automáticamente", "error");
    }
  };

  const totalRamos = ordenPrioridad.length;
  const pasoActual = Object.keys(inscritos).length + 1;
  const ramoTieneAyudantia = Boolean(
    ramoActual?.secciones.some((s) =>
      s.bloques.some((b) => b.tipo === "ayudantia" || b.tipo === "ayudantia_opcional"),
    ),
  );
  const ramoAyudIgnorada = Boolean(
    ramoActual && (filtros.ignorarAyudantias || ignRamosSet.has(ramoActual.codigo)),
  );

  if (!ramosSeleccionados.length) return null;

  return (
    <div className="space-y-4">
      {/* ── Cola de prioridad + ramos ya inscritos ── */}
      <div className="rounded-2xl border border-line bg-surface-2/50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-bold text-fg">
              Orden de prioridad ({Object.keys(inscritos).length}/{totalRamos} inscritos)
            </p>
            <p className="text-[11px] text-fg-3">
              Ajusta con las flechas qué ramo quieres inscribir primero en el portal.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <TutorialGuia
              id="horarios-simular"
              titulo="Cómo simular tu toma de ramos"
              etiquetaBoton="Ver guía"
              pasos={PASOS_SIMULAR_TOMA}
            />
            {(Object.keys(inscritos).length > 0 || sinCupo.length > 0) && (
              <Boton
                variante="fantasma"
                tamano="sm"
                icono={<RotateCcw className="size-3.5" />}
                onClick={reiniciarSimulacion}
              >
                Reiniciar simulación
              </Boton>
            )}
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {ordenPrioridad.map((cod, idx) => {
            const color = colorDeRamo(codigosOrden, cod);
            const paqInscrito = inscritos[cod];
            const esActual = cod === codigoActual;
            const puedeSubir = !paqInscrito && idx > 0 && !inscritosSet.has(ordenPrioridad[idx - 1]);
            const puedeBajar = !paqInscrito && idx < ordenPrioridad.length - 1;

            return (
              <div
                key={cod}
                className={cx(
                  "inline-flex items-center gap-1 rounded-2xl border py-0.5 pr-1 pl-2.5 text-[11.5px] font-bold transition-all sm:rounded-full sm:py-1",
                  paqInscrito
                    ? "border-ok/40 bg-ok-soft text-ok"
                    : esActual
                      ? "border-accent bg-accent text-accent-fg shadow-soft"
                      : "border-line-strong bg-surface text-fg-2",
                )}
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: esActual ? "currentColor" : color }}
                  aria-hidden="true"
                />
                <span className="font-mono">{cod}</span>
                {paqInscrito ? (
                  <>
                    <Check className="size-3" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => deshacerInscripcion(cod)}
                      title={`Deshacer inscripción de ${cod}`}
                      aria-label={`Deshacer inscripción de ${cod}`}
                      className="inline-flex items-center justify-center rounded-xl p-1 hover:bg-ok/20 sm:rounded-full sm:p-0.5"
                    >
                      <Undo2 className="size-3.5 sm:size-3" />
                    </button>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-0.5">
                    {puedeSubir && (
                      <button
                        type="button"
                        onClick={() => moverPrioridad(cod, -1)}
                        aria-label={`Subir prioridad de ${cod}`}
                        className="inline-flex items-center justify-center rounded-xl p-1 opacity-80 hover:opacity-100 sm:rounded-full sm:p-0.5"
                      >
                        <ArrowLeft className="size-3.5 sm:size-3" />
                      </button>
                    )}
                    {puedeBajar && (
                      <button
                        type="button"
                        onClick={() => moverPrioridad(cod, 1)}
                        aria-label={`Bajar prioridad de ${cod}`}
                        className="inline-flex items-center justify-center rounded-xl p-1 opacity-80 hover:opacity-100 sm:rounded-full sm:p-0.5"
                      >
                        <ArrowRight className="size-3.5 sm:size-3" />
                      </button>
                    )}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Tarjeta grande del ramo actual (con animación hacia la derecha al inscribir) ── */}
      {ramoActual ? (
        <div
          key={ramoActual.codigo}
          className={cx(
            "rounded-3xl border border-line-strong bg-surface p-4 shadow-soft transition-all duration-200 ease-out sm:p-5",
            animandoSalida ? "translate-x-12 scale-[0.98] opacity-0" : "translate-x-0 scale-100 opacity-100",
          )}
        >
          {/* Cabecera de la tarjeta grande */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3.5">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span
                className="mt-1 size-3.5 shrink-0 rounded-full"
                style={{ backgroundColor: colorDeRamo(codigosOrden, ramoActual.codigo) }}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Insignia tono="acento">
                    Paso {pasoActual} de {totalRamos}
                  </Insignia>
                  <span className="font-mono text-[13px] font-extrabold text-fg">
                    {ramoActual.codigo}
                  </span>
                  <span className="text-[12px] font-semibold text-fg-3">
                    {ramoActual.creditos} cr
                  </span>
                </div>
                <h2 className="mt-1 break-words text-[16px] font-extrabold text-fg sm:text-[18px]">
                  {ramoActual.nombre}
                </h2>
                <p className="mt-0.5 text-[12px] text-fg-2">
                  Elige una sección o marca cuáles están sin cupo en el portal para recalcular al instante.
                </p>
              </div>
            </div>

            {opcionActiva && !opcionActiva.sinCupo && opcionActiva.variaciones.length > 0 && (
              <Boton
                variante="primario"
                tamano="md"
                icono={<ArrowRight className="size-4" />}
                onClick={() => inscribirActual(opcionActiva.sec.paquete)}
              >
                Inscribir {opcionActiva.sec.seccion}
              </Boton>
            )}
          </div>

          {/* Alerta si no quedan opciones compatibles */}
          {(!opcionActiva || opcionActiva.sinCupo || opcionActiva.variaciones.length === 0) && (
            <div className="mt-3">
              <Aviso tono="warn" icono={<AlertTriangle className="size-4" />}>
                <div className="space-y-2">
                  <p className="font-bold">
                    No quedan secciones compatibles para {ramoActual.codigo} con los cupos e inscritos actuales.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {sinCupo.length > 0 && (
                      <Boton
                        variante="secundario"
                        tamano="sm"
                        onClick={() => setSinCupo([])}
                      >
                        Restaurar {sinCupo.length} sin cupo
                      </Boton>
                    )}
                    {ramoTieneAyudantia && !ramoAyudIgnorada && (
                      <Boton
                        variante="secundario"
                        tamano="sm"
                        onClick={() => onToggleIgnorarAyudantiaRamo(ramoActual.codigo)}
                      >
                        Quitar ayudantía de {ramoActual.codigo}
                      </Boton>
                    )}
                    {Object.keys(inscritos).length > 0 && (
                      <Boton
                        variante="secundario"
                        tamano="sm"
                        onClick={() => {
                          const ultimo = [...ordenPrioridad].reverse().find((c) => inscritosSet.has(c));
                          if (ultimo) deshacerInscripcion(ultimo);
                        }}
                      >
                        Deshacer último inscrito
                      </Boton>
                    )}
                  </div>
                </div>
              </Aviso>
            </div>
          )}

          {/* Lista de secciones ordenadas por prioridad/similitud + mini-foto de color por opción */}
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {opcionesActuales.map((op, idx) => {
              const seleccionada = opcionActiva?.sec.paquete === op.sec.paquete;
              const disponible = !op.sinCupo && op.variaciones.length > 0;
              return (
                <div
                  key={op.sec.paquete}
                  className={cx(
                    "flex flex-col justify-between gap-2.5 rounded-2xl border p-3 transition-all",
                    op.sinCupo
                      ? "border-line bg-surface-2/40 opacity-55"
                      : seleccionada
                        ? "border-accent bg-accent-soft/60 ring-2 ring-accent/25"
                        : disponible
                          ? "border-line-strong bg-surface hover:border-accent/60"
                          : "border-line bg-surface-2/50 opacity-70",
                  )}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <button
                      type="button"
                      disabled={!disponible}
                      onClick={() => setPaqueteElegido(op.sec.paquete)}
                      className="min-w-0 flex-1 text-left disabled:cursor-not-allowed"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        {idx === 0 && disponible && (
                          <span className="rounded-full bg-ok-soft px-2 py-px text-[10px] font-bold text-ok">
                            Mejor opción
                          </span>
                        )}
                        <span className="text-[13px] font-extrabold text-fg">{op.sec.seccion}</span>
                        <span className="font-mono text-[11px] font-semibold text-fg-3">
                          {op.sec.paquete}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[12px] font-medium text-fg-2">
                        {op.sec.profesor || "Docente por definir"}
                        {profesorLabDeSeccion(op.sec.bloques)
                          ? ` · Lab: ${profesorLabDeSeccion(op.sec.bloques)}`
                          : ""}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[10.5px] text-fg-3">
                        {resumenBloques(op.sec.bloques)}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {op.mejor ? (
                          <>
                            <Insignia tono={op.mejor.metricas.puntajeGod >= 70 ? "ok" : "acento"}>
                              {op.mejor.metricas.puntajeGod}/100
                            </Insignia>
                            <Insignia tono={op.mejor.metricas.ventanas === 0 ? "ok" : "neutro"}>
                              {op.mejor.metricas.ventanas} vent.
                            </Insignia>
                            <span className="text-[11px] font-semibold text-fg-3">
                              {op.variaciones.length} {op.variaciones.length === 1 ? "variación" : "variaciones"}
                            </span>
                          </>
                        ) : (
                          <span className="text-[11px] font-semibold text-warn">
                            {op.sinCupo ? "Marcada sin cupo" : "Choca con ramos ya inscritos"}
                          </span>
                        )}
                      </div>
                    </button>

                    {/* Miniatura de color (sin texto) del mejor horario con esta sección */}
                    {op.mejor && (
                      <button
                        type="button"
                        onClick={() => setPaqueteElegido(op.sec.paquete)}
                        aria-label={`Previsualizar ${op.sec.seccion}`}
                        className="w-[74px] shrink-0"
                      >
                        <MiniGrillaColor
                          secciones={op.mejor.secciones}
                          codigosOrden={codigosOrden}
                          codigoResaltado={ramoActual.codigo}
                          inscritosSet={inscritosSet}
                          ignorarAyudantiaOpcional={filtros.ignorarAyudantiaOpcional}
                          ignorarAyudantias={Boolean(filtros.ignorarAyudantias)}
                          ignorarAyudantiasRamos={ignRamosSet}
                          compacta
                        />
                      </button>
                    )}
                  </div>

                  {/* Acciones rápidas por sección: Copiar paquete, Sin cupo, Inscribir */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-line pt-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void copiarPaquete(op.sec.paquete)}
                        className="inline-flex min-h-7 items-center gap-1 rounded-full bg-surface-2 px-2.5 text-[11px] font-semibold text-fg-2 hover:text-fg"
                      >
                        {copiadoPaq === op.sec.paquete ? (
                          <Check className="size-3 text-ok" />
                        ) : (
                          <Copy className="size-3" />
                        )}
                        <span>{copiadoPaq === op.sec.paquete ? "Copiado" : "Copiar"}</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={op.sinCupo}
                        onClick={() => toggleSinCupo(op.sec.paquete)}
                        className={cx(
                          "inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors",
                          op.sinCupo
                            ? "bg-danger-soft text-danger"
                            : "bg-surface-2 text-fg-2 hover:bg-danger-soft hover:text-danger",
                        )}
                      >
                        <Ban className="size-3" />
                        <span>{op.sinCupo ? "Restaurar cupo" : "Sin cupo"}</span>
                      </button>
                    </div>

                    {disponible && (
                      <button
                        type="button"
                        onClick={() => inscribirActual(op.sec.paquete)}
                        className={cx(
                          "inline-flex min-h-7 items-center gap-1 rounded-full px-3 text-[11.5px] font-bold transition-colors",
                          seleccionada
                            ? "bg-accent text-accent-fg"
                            : "bg-surface-2 text-fg hover:bg-accent hover:text-accent-fg",
                        )}
                      >
                        <span>Inscribir</span>
                        <ArrowRight className="size-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Galería de "fotos" de color sin texto: todas las variaciones posibles si eliges esta sección */}
          {opcionActiva && variacionesVisibles.length > 0 && (
            <div className="mt-5 border-t border-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[13px] font-bold text-fg">
                    Cómo quedaría tu horario con {opcionActiva.sec.seccion} ({opcionActiva.variaciones.length}{" "}
                    {opcionActiva.variaciones.length === 1 ? "variación" : "variaciones"})
                  </h3>
                  <p className="text-[11.5px] text-fg-3">
                    Bloques sólidos resaltados = {ramoActual.codigo}. Bloques atenuados = resto de ramos posibles.
                  </p>
                </div>
                {/* Leyenda compacta de colores */}
                <div className="flex flex-wrap items-center gap-2">
                  {codigosOrden.map((cod) => (
                    <span key={cod} className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-fg-2">
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: colorDeRamo(codigosOrden, cod) }}
                        aria-hidden="true"
                      />
                      <span className="font-mono">{cod}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
                {variacionesVisibles.map((h, i) => {
                  const activa = i === variacionSegura;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      aria-pressed={activa}
                      onClick={() => setVariacionIdx(i)}
                      className={cx(
                        "flex flex-col gap-1.5 rounded-2xl border p-2 text-left transition-all",
                        activa
                          ? "border-accent bg-accent-soft/50 ring-2 ring-accent/30"
                          : "border-line bg-surface hover:border-line-strong",
                      )}
                    >
                      <MiniGrillaColor
                        secciones={h.secciones}
                        codigosOrden={codigosOrden}
                        codigoResaltado={ramoActual.codigo}
                        inscritosSet={inscritosSet}
                        ignorarAyudantiaOpcional={filtros.ignorarAyudantiaOpcional}
                        ignorarAyudantias={Boolean(filtros.ignorarAyudantias)}
                        ignorarAyudantiasRamos={ignRamosSet}
                      />
                      <div className="flex items-center justify-between gap-1 px-0.5 text-[10.5px] font-bold tabular">
                        <span className="inline-flex items-center gap-0.5 text-fg">
                          <Zap className="size-3 text-accent" aria-hidden="true" />
                          {h.metricas.puntajeGod}/100
                        </span>
                        <span className="text-fg-3">
                          {h.metricas.ventanas} vent. · {h.metricas.diasConClases} días
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ── Estado final: todos los ramos inscritos ── */
        <div className="rounded-3xl border border-ok/40 bg-surface p-5 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 aria-hidden="true" className="size-6 text-ok" />
              <div>
                <h2 className="text-[16px] font-extrabold text-fg">
                  Toma de ramos simulada completa
                </h2>
                <p className="text-[12.5px] text-fg-2">
                  Inscribiste los {seccionesInscritas.length} ramos sin topes.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Boton
                variante="primario"
                tamano="sm"
                icono={<Check className="size-4" />}
                onClick={() => onAplicarHorario(inscritos)}
              >
                Aplicar a mi horario
              </Boton>
              <Boton
                variante="secundario"
                tamano="sm"
                icono={<Copy className="size-4" />}
                onClick={() => void copiarTodos()}
              >
                Copiar paquetes
              </Boton>
              <Boton
                variante="fantasma"
                tamano="sm"
                icono={<RotateCcw className="size-3.5" />}
                onClick={reiniciarSimulacion}
              >
                Simular de nuevo
              </Boton>
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-[220px_minmax(0,1fr)]">
            <MiniGrillaColor
              secciones={seccionesInscritas}
              codigosOrden={codigosOrden}
              inscritosSet={inscritosSet}
              ignorarAyudantiaOpcional={filtros.ignorarAyudantiaOpcional}
              ignorarAyudantias={Boolean(filtros.ignorarAyudantias)}
              ignorarAyudantiasRamos={ignRamosSet}
            />
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
              {seccionesInscritas.map((sec) => (
                <div
                  key={sec.paquete}
                  className="flex flex-wrap items-center justify-between gap-2 bg-surface px-3 py-2 text-[12px]"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: colorDeRamo(codigosOrden, sec.codigo) }}
                      aria-hidden="true"
                    />
                    <span className="font-mono font-extrabold text-fg">{sec.codigo}</span>
                    <span className="font-semibold text-fg-2">{sec.seccion}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11.5px] font-bold text-fg">{sec.paquete}</span>
                    <button
                      type="button"
                      onClick={() => void copiarPaquete(sec.paquete)}
                      className="rounded-full bg-surface-2 px-2 py-0.5 text-[10.5px] font-semibold text-fg-2 hover:text-fg"
                    >
                      Copiar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
