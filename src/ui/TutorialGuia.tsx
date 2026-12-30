import { ArrowRight, BookOpen, Check, CheckCircle2, ChevronLeft, ChevronRight, FileSpreadsheet, FileUp, Maximize2, Minimize2, X } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { escribirLocal, leerLocal } from "../store/ui";
import { Boton, BotonIcono, cx } from "./primitives";

export type VisualTutorial =
  | {
      tipo: "imagen";
      src: string;
      alt: string;
      /** Porcentaje X (0–100) del objetivo en la imagen. */
      focoX: number;
      /** Porcentaje Y (0–100) del objetivo en la imagen. */
      focoY: number;
      /** Factor de zoom (ej. 2.2). */
      zoom: number;
      /** Etiqueta corta que aparece junto al punto pulsante. */
      etiquetaFoco?: string;
    }
  | {
      tipo: "subir-planner";
    };

export interface PasoTutorial {
  titulo: string;
  descripcion: string;
  accionSugerida?: string;
  visual?: VisualTutorial;
}

export interface TutorialGuiaProps {
  id: string;
  titulo: string;
  pasos: PasoTutorial[];
  etiquetaBoton?: string;
  autoAbrir?: boolean;
  className?: string;
}

const PREFIJO_LOCAL = "notas.v1.tutorial.";

export function claveTutorial(id: string): string {
  return `${PREFIJO_LOCAL}${id}`;
}

export function tutorialVisto(id: string): boolean {
  return leerLocal(claveTutorial(id)) === "1";
}

export function marcarTutorialVisto(id: string): void {
  escribirLocal(claveTutorial(id), "1");
}

export function reiniciarTutorialVisto(id: string): void {
  escribirLocal(claveTutorial(id), null);
}

export function acotarPaso(indice: number, total: number): number {
  if (total <= 0 || !Number.isFinite(indice)) return 0;
  return Math.min(total - 1, Math.max(0, Math.trunc(indice)));
}

export function debeAutoAbrir(id: string, autoAbrir: boolean, totalPasos: number): boolean {
  return autoAbrir && totalPasos > 0 && !tutorialVisto(id);
}

function VistaPreviaPaso({ visual, pasoKey }: { visual: VisualTutorial; pasoKey: string }) {
  const [acercado, setAcercado] = useState(true);

  useEffect(() => {
    setAcercado(true);
  }, [pasoKey]);

  if (visual.tipo === "subir-planner") {
    return (
      <div className="mb-4 overflow-hidden rounded-2xl border border-line bg-surface-2 shadow-soft">
        <div className="flex items-center gap-1.5 border-b border-line bg-surface px-3 py-2">
          <span className="size-2 rounded-full bg-danger/70" aria-hidden="true" />
          <span className="size-2 rounded-full bg-warn/70" aria-hidden="true" />
          <span className="size-2 rounded-full bg-ok/70" aria-hidden="true" />
          <span className="ml-1.5 text-[11px] font-bold text-fg-3">Mi Carrera · Importar desde la UDP</span>
        </div>
        <div className="p-3.5">
          <div className="mx-auto max-w-[300px] space-y-2.5 rounded-2xl border border-line bg-surface p-3 shadow-soft">
            <div className="flex gap-1 rounded-full bg-surface-2 p-0.5 text-[10.5px] font-bold">
              <span className="flex-1 rounded-full py-1 text-center text-fg-3">Solo malla · PDF</span>
              <span className="flex-1 rounded-full bg-accent py-1 text-center text-accent-fg shadow-soft">
                Completo · Excel
              </span>
            </div>
            <div className="relative flex flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-accent/70 bg-accent-soft/40 px-3 py-4 text-center">
              <div className="tutorial-archivo inline-flex items-center gap-1.5 rounded-full border border-ok/40 bg-surface px-2.5 py-1 text-[11px] font-bold text-fg shadow-soft">
                <FileSpreadsheet className="size-3.5 text-ok" aria-hidden="true" />
                <span>planner.xlsx</span>
              </div>
              <div className="flex items-center gap-1 text-[11.5px] font-bold text-accent">
                <FileUp className="size-3.5" aria-hidden="true" />
                <span>Suelta o elige tu Excel aquí</span>
              </div>
            </div>
            <div className="flex items-center justify-center gap-1.5 rounded-xl bg-ok-soft px-2.5 py-1.5 text-[11px] font-bold text-ok">
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Malla, notas y PPA completados</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const escala = acercado ? visual.zoom : 1;
  const invEscala = 1 / escala;
  // Centra el punto objetivo en el recuadro y evita mostrar bordes vacíos (acotado a los límites de la imagen).
  const centrar = (foco: number) => {
    const ideal = 50 - visual.zoom * foco;
    return Math.min(0, Math.max(100 - 100 * visual.zoom, ideal));
  };
  const estiloZoom = {
    transformOrigin: "0% 0%",
    "--tz-scale": String(visual.zoom),
    "--tz-x": `${centrar(visual.focoX)}%`,
    "--tz-y": `${centrar(visual.focoY)}%`,
  } as CSSProperties;

  return (
    <div className="mb-4 overflow-hidden rounded-2xl border border-line bg-surface-2 shadow-soft">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-3 py-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="size-2 shrink-0 rounded-full bg-danger/70" aria-hidden="true" />
          <span className="size-2 shrink-0 rounded-full bg-warn/70" aria-hidden="true" />
          <span className="size-2 shrink-0 rounded-full bg-ok/70" aria-hidden="true" />
          <span className="ml-1 truncate text-[11px] font-bold text-fg-3">Portal UDP</span>
        </div>
        <button
          type="button"
          onClick={() => setAcercado((v) => !v)}
          className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[10.5px] font-bold text-fg-2 hover:text-fg"
        >
          {acercado ? (
            <>
              <Minimize2 className="size-3" aria-hidden="true" />
              <span>Ver completa</span>
            </>
          ) : (
            <>
              <Maximize2 className="size-3" aria-hidden="true" />
              <span>Acercar</span>
            </>
          )}
        </button>
      </div>
      <div className="relative aspect-video w-full overflow-hidden bg-surface-3">
        <div
          key={`${pasoKey}-${acercado ? "zoom" : "full"}`}
          style={estiloZoom}
          className={cx("relative h-full w-full", acercado && "tutorial-zoom")}
        >
          <img
            src={visual.src}
            alt={visual.alt}
            className="h-full w-full object-cover select-none"
            draggable={false}
          />
          <div
            aria-hidden="true"
            style={{
              left: `${visual.focoX}%`,
              top: `${visual.focoY}%`,
              transform: `scale(${invEscala})`,
            }}
            className="pointer-events-none absolute"
          >
            <span className="tutorial-ripple absolute left-0 top-0 size-9 rounded-full border-2 border-accent bg-accent/20" />
            <span className="tutorial-tap absolute left-0 top-0 size-4 rounded-full border-2 border-white bg-accent shadow-md" />
            {visual.etiquetaFoco && (
              <span className="absolute top-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-extrabold text-accent-fg shadow-md">
                {visual.etiquetaFoco}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Guía paso a paso reutilizable para flujos complejos.
 * Se abre automáticamente solo la primera vez (si `autoAbrir` es true) y
 * ofrece un botón compacto para repetirla en cualquier momento.
 */
export function TutorialGuia({
  id,
  titulo,
  pasos,
  etiquetaBoton = "Ver guía",
  autoAbrir = true,
  className,
}: TutorialGuiaProps) {
  const total = pasos.length;
  const [abierto, setAbierto] = useState(() => debeAutoAbrir(id, autoAbrir, total));
  const [paso, setPaso] = useState(0);
  const [idPrevio, setIdPrevio] = useState(id);

  if (idPrevio !== id) {
    setIdPrevio(id);
    setPaso(0);
    setAbierto(debeAutoAbrir(id, autoAbrir, total));
  }

  const indice = acotarPaso(paso, total);
  const actual = pasos[indice];
  const esPrimero = indice === 0;
  const esUltimo = indice >= total - 1;

  const tituloId = useId();
  const pasoId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const cerrar = useCallback(() => {
    marcarTutorialVisto(id);
    setAbierto(false);
  }, [id]);

  const abrirDesdeInicio = useCallback(() => {
    setPaso(0);
    setAbierto(true);
  }, []);

  const irAnterior = useCallback(() => {
    setPaso((p) => acotarPaso(p - 1, total));
  }, [total]);

  const irSiguiente = useCallback(() => {
    setPaso((p) => acotarPaso(p + 1, total));
  }, [total]);

  useLayoutEffect(() => {
    if (!abierto || !dialogRef.current) return;
    const dialogo = dialogRef.current;
    const previo = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    if (typeof dialogo.showModal === "function" && !dialogo.open) dialogo.showModal();
    document.body.style.overflow = "hidden";
    const inicial =
      dialogo.querySelector<HTMLElement>("[data-autofocus]") ??
      dialogo;
    inicial?.focus();
    return () => {
      if (typeof dialogo.close === "function" && dialogo.open) dialogo.close();
      document.body.style.overflow = overflow;
      if (previo?.isConnected) previo.focus();
    };
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cerrar();
        return;
      }
      const objetivo = e.target as HTMLElement | null;
      const enCampo =
        objetivo instanceof HTMLInputElement ||
        objetivo instanceof HTMLTextAreaElement ||
        objetivo instanceof HTMLSelectElement;
      if (enCampo) return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        irSiguiente();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        irAnterior();
      }
    };
    document.addEventListener("keydown", alPulsar);
    return () => document.removeEventListener("keydown", alPulsar);
  }, [abierto, cerrar, irAnterior, irSiguiente]);

  if (total === 0 || !actual) return null;

  const progresoPct = Math.round(((indice + 1) / total) * 100);
  const tieneVisual = pasos.some((p) => Boolean(p.visual));

  return (
    <>
      <Boton
        variante="fantasma"
        tamano="sm"
        icono={<BookOpen className="size-4" aria-hidden="true" />}
        onClick={abrirDesdeInicio}
        className={cx("text-fg-2", className)}
      >
        {etiquetaBoton}
      </Boton>

      {abierto &&
        createPortal(
          <dialog
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={tituloId}
            aria-describedby={pasoId}
            onCancel={(e) => {
              e.preventDefault();
              cerrar();
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) cerrar();
            }}
            className="fixed inset-0 z-50 m-0 flex h-dvh max-h-none w-screen max-w-none items-end justify-center border-0 bg-transparent p-0 text-fg backdrop:bg-black/55 backdrop:backdrop-blur-[3px] sm:items-center sm:p-4"
          >
            <div
              tabIndex={-1}
              className={cx(
                "animar-entrada max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl border border-line bg-surface pb-[env(safe-area-inset-bottom)] text-fg shadow-pop outline-none sm:rounded-3xl",
                tieneVisual ? "max-w-lg" : "max-w-md",
              )}
            >
              <div className="flex items-start gap-3.5 px-6 pt-6">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
                  <BookOpen className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-bold text-accent">
                    Paso {indice + 1} de {total}
                  </p>
                  <h2 id={tituloId} className="text-lg leading-snug font-bold tracking-tight text-fg">
                    {titulo}
                  </h2>
                </div>
                <BotonIcono
                  etiqueta="Cerrar guía"
                  data-cerrar
                  onClick={cerrar}
                  className="-mt-1 -mr-2"
                >
                  <X className="size-4.5" aria-hidden="true" />
                </BotonIcono>
              </div>

              {total > 1 && (
                <div className="px-6 pt-4">
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full bg-accent transition-[width] duration-200"
                      style={{ width: `${progresoPct}%` }}
                    />
                  </div>
                  <div
                    className="mt-2.5 flex items-center justify-center gap-1.5"
                    role="group"
                    aria-label="Pasos de la guía"
                  >
                    {pasos.map((item, i) => {
                      const activo = i === indice;
                      return (
                        <button
                          key={`${i}-${item.titulo}`}
                          type="button"
                          aria-label={`Ir al paso ${i + 1} de ${total}: ${item.titulo}`}
                          aria-current={activo ? "step" : undefined}
                          onClick={() => setPaso(acotarPaso(i, total))}
                          className="inline-flex items-center justify-center rounded-full p-1.5"
                        >
                          <span
                            aria-hidden="true"
                            className={cx(
                              "block h-2 rounded-full transition-all",
                              activo
                                ? "w-6 bg-accent"
                                : "w-2 bg-line-strong hover:bg-fg-3",
                            )}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div id={pasoId} className="px-6 py-5">
                {actual.visual && <VistaPreviaPaso visual={actual.visual} pasoKey={`${id}-${indice}`} />}
                <h3 className="text-[15px] font-bold tracking-tight text-fg">
                  {actual.titulo}
                </h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-fg-2">
                  {actual.descripcion}
                </p>
                {actual.accionSugerida && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-accent-line bg-accent-soft px-4 py-3 text-[13px] leading-relaxed text-fg">
                    <ArrowRight
                      className="mt-0.5 size-4 shrink-0 text-accent"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <span className="font-semibold text-accent">Sugerencia: </span>
                      <span>{actual.accionSugerida}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-6 py-4">
                <div>
                  {!esUltimo && (
                    <Boton variante="fantasma" tamano="sm" onClick={cerrar}>
                      Saltar
                    </Boton>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {total > 1 && (
                    <Boton
                      variante="secundario"
                      tamano="sm"
                      disabled={esPrimero}
                      onClick={irAnterior}
                      icono={<ChevronLeft className="size-4" aria-hidden="true" />}
                    >
                      Anterior
                    </Boton>
                  )}
                  {esUltimo ? (
                    <Boton
                      variante="primario"
                      tamano="sm"
                      data-autofocus
                      onClick={cerrar}
                      icono={<Check className="size-4" aria-hidden="true" />}
                    >
                      Entendido
                    </Boton>
                  ) : (
                    <Boton
                      variante="primario"
                      tamano="sm"
                      data-autofocus
                      onClick={irSiguiente}
                    >
                      Siguiente
                      <ChevronRight className="size-4" aria-hidden="true" />
                    </Boton>
                  )}
                </div>
              </div>
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
