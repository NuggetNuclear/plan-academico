import {
  AlertTriangle,
  Bookmark,
  CalendarPlus,
  Check,
  Copy,
  NotebookPen,
  Printer,
} from "lucide-react";
import { useState } from "react";
import {
  descargarHorarioICS,
  imprimirHorario,
  textoPaquetesParaCopiar,
} from "../../core/horarios/exportar";
import { alternativasDeSeccion } from "../../core/horarios/motor";
import type { InfoRamoOferta } from "../../core/horarios/malla";
import type {
  HorarioGenerado,
  SeccionOferta,
  TopeAyudantia,
} from "../../core/horarios/types";
import { toast } from "../../store/ui";
import { Boton, Insignia, cx } from "../../ui/primitives";
import { colorDeRamo, profesorLabDeSeccion, resumenBloques } from "./colores";

interface Props {
  secciones: SeccionOferta[];
  codigosOrden: string[];
  infoPorCodigo?: Map<string, InfoRamoOferta>;
  periodo: string;
  carrera: string;
  /** Solo en modo automático: permite cambiar la sección de un ramo sin mover el resto. */
  horariosAuto?: HorarioGenerado[];
  indiceAuto?: number;
  onCambiarIndiceAuto?: (idx: number) => void;
  esFavoritoActual: boolean;
  onToggleFavorito: () => void;
  onLlevarANotas: () => void;
  topesAyudantia?: TopeAyudantia[];
}

export function PanelResumen({
  secciones,
  codigosOrden,
  infoPorCodigo,
  periodo,
  carrera,
  horariosAuto,
  indiceAuto = 0,
  onCambiarIndiceAuto,
  esFavoritoActual,
  onToggleFavorito,
  onLlevarANotas,
  topesAyudantia = [],
}: Props) {
  const [copiado, setCopiado] = useState(false);

  const copiarPaquetes = async () => {
    const txt = textoPaquetesParaCopiar(secciones, periodo);
    try {
      await navigator.clipboard.writeText(txt);
      setCopiado(true);
      toast("Paquetes copiados al portapapeles");
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      toast("No se pudo copiar automáticamente", "error");
    }
  };

  const totalCr = secciones.reduce((s, x) => s + (x.esPostulacionAyudante ? 0 : x.creditos), 0);
  const countRegulares = secciones.filter((s) => !s.esPostulacionAyudante).length;
  const countAyudantias = secciones.filter((s) => s.esPostulacionAyudante).length;
  const paquetesConTope = new Set(topesAyudantia.map((t) => t.ayudantia.paquete));

  return (
    <div className="space-y-4">
      {/* ── Acciones del horario activo ── */}
      {secciones.length > 0 && (
        <section className="card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="break-words text-[15px] font-bold text-fg">
                Paquetes para toma de ramos
              </h2>
              <p className="text-[12px] text-fg-3">
                Códigos listos para copiar y pegar en el portal de inscripción UDP.
              </p>
              <p className="mt-0.5 text-[12.5px] text-fg-2 tabular">
                {countRegulares} {countRegulares === 1 ? "asignatura" : "asignaturas"}
                {countAyudantias > 0
                  ? ` + ${countAyudantias} ${countAyudantias === 1 ? "ayudantía" : "ayudantías"}`
                  : ""}{" "}
                · <strong>{totalCr} créditos</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Boton
                variante="primario"
                tamano="sm"
                title="Guarda estos ramos y sus secciones en tu semestre actual de Notas y Mi horario actual"
                icono={<NotebookPen className="size-4" />}
                onClick={onLlevarANotas}
              >
                Llevar a Notas
              </Boton>
              <Boton
                variante="secundario"
                tamano="sm"
                icono={copiado ? <Check className="size-4 text-ok" /> : <Copy className="size-4" />}
                onClick={copiarPaquetes}
              >
                {copiado ? "Copiado" : "Copiar paquetes"}
              </Boton>
              <Boton
                variante={esFavoritoActual ? "suave" : "secundario"}
                tamano="sm"
                aria-pressed={esFavoritoActual}
                icono={<Bookmark className={cx("size-4", esFavoritoActual && "fill-current")} />}
                onClick={onToggleFavorito}
              >
                {esFavoritoActual ? "Opción guardada" : "Guardar opción"}
              </Boton>
              <Boton
                variante="fantasma"
                tamano="sm"
                aria-label="Exportar horario a PDF"
                icono={<Printer className="size-4" />}
                onClick={() => imprimirHorario(secciones, periodo, carrera)}
              >
                PDF
              </Boton>
              <Boton
                variante="fantasma"
                tamano="sm"
                aria-label="Descargar horario en formato calendario .ics"
                icono={<CalendarPlus className="size-4" />}
                onClick={() => {
                  descargarHorarioICS(secciones, periodo);
                  toast("Calendario .ics descargado");
                }}
              >
                .ics
              </Boton>
            </div>
          </div>

          {/* Lista de paquetes seleccionados */}
          <div className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line">
            {secciones.map((sec, idxRamo) => {
              const color = colorDeRamo(codigosOrden, sec.codigo);
              const alts =
                !sec.esPostulacionAyudante && horariosAuto && onCambiarIndiceAuto
                  ? alternativasDeSeccion(horariosAuto, indiceAuto, idxRamo)
                  : [];
              const tieneTopeAyud = Boolean(sec.esPostulacionAyudante) && paquetesConTope.has(sec.paquete);

              return (
                <div
                  key={sec.paquete}
                  className="flex flex-col gap-2 bg-surface px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className="mt-1.5 size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[12.5px] font-extrabold text-fg">
                          {sec.codigo}
                        </span>
                        <span className="text-[13px] font-bold text-fg">{sec.nombre}</span>
                        {sec.esPostulacionAyudante ? (
                          <Insignia tono="acento">Postulación ayudantía</Insignia>
                        ) : (
                          <Insignia tono="neutro">{sec.creditos} cr</Insignia>
                        )}
                        {tieneTopeAyud && (
                          <Insignia tono="warn" icono={<AlertTriangle className="size-3" />}>
                            Tope permitido
                          </Insignia>
                        )}
                        {sec.bLearning && <Insignia tono="info">B-Learning</Insignia>}
                        {infoPorCodigo?.get(sec.codigo)?.estado === "bloqueado" && (
                          <Insignia tono="warn">Condicional · requiere levantamiento (Dirección de Escuela)</Insignia>
                        )}
                      </div>
                      <p className="mt-0.5 text-[12px] text-fg-2">
                        {sec.profesor || "Docente por definir"}
                        {profesorLabDeSeccion(sec.bloques) && (
                          <span> · Lab: {profesorLabDeSeccion(sec.bloques)}</span>
                        )}{" "}
                        ·{" "}
                        <span className="font-mono text-[11px] text-fg-3">
                          {resumenBloques(sec.bloques)}
                        </span>
                      </p>
                      {sec.esPostulacionAyudante && sec.bloquesCatedraRef && sec.bloquesCatedraRef.length > 0 && (() => {
                        const topes: string[] = [];
                        for (const ev of sec.bloquesCatedraRef) {
                          const choca = secciones.find(
                            (o) =>
                              o.codigo !== sec.codigo &&
                              o.bloques.some((b) => b.dia === ev.dia && b.bloque === ev.bloque),
                          );
                          if (choca) topes.push(`${ev.dia}-${ev.bloque} con ${choca.codigo}`);
                        }
                        return (
                          <p className={cx("mt-0.5 text-[11px] font-semibold", topes.length ? "text-warn" : "text-fg-3")}>
                            Cátedra (ref.): {resumenBloques(sec.bloquesCatedraRef)}
                            {topes.length > 0 ? ` · topa en ${topes.join(", ")}` : " · sin tope con tus clases"}
                          </p>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {alts.length > 1 && onCambiarIndiceAuto ? (
                      <select
                        aria-label={`Cambiar sección de ${sec.nombre}`}
                        value={indiceAuto}
                        onChange={(e) => onCambiarIndiceAuto(Number(e.target.value))}
                        className="w-full min-w-0 rounded-xl border border-line-strong bg-surface-2 px-2.5 py-1 text-[12px] font-bold text-fg sm:w-auto"
                      >
                        {alts.map((a) => (
                          <option key={a.seccion.paquete} value={a.indiceHorario}>
                            {a.seccion.seccion} · {a.seccion.paquete} ({a.seccion.vacantes} vac.)
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="rounded-xl bg-surface-2 px-2.5 py-1 font-mono text-[12px] font-bold text-fg">
                        {sec.paquete}
                      </span>
                    )}
                    <Insignia tono={sec.vacantes > 0 ? "ok" : "neutro"}>
                      {sec.vacantes} vac.
                    </Insignia>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
