import { ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { escribirLocal, leerLocal } from "../store/ui";
import { Boton, BotonIcono, cx } from "./primitives";

export interface PasoTutorial {
  titulo: string;
  descripcion: string;
  accionSugerida?: string;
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
  const dialogRef = useRef<HTMLDivElement>(null);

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
    if (!abierto) return;
    const previo = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const inicial =
      dialogRef.current?.querySelector<HTMLElement>("[data-autofocus]") ??
      dialogRef.current;
    inicial?.focus();
    return () => {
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
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[3px] sm:items-center sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) cerrar();
            }}
          >
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={tituloId}
              aria-describedby={pasoId}
              tabIndex={-1}
              className="animar-entrada max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl border border-line bg-surface pb-[env(safe-area-inset-bottom)] text-fg shadow-pop outline-none sm:rounded-3xl"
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
          </div>,
          document.body,
        )}
    </>
  );
}
