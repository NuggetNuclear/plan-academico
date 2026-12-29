import {
  CalendarClock,
  CalendarPlus,
  Check,
  Copy,
  NotebookPen,
  Printer,
  SlidersHorizontal,
} from "lucide-react";
import { useMemo, useState } from "react";
import { nombreRamo, siglaRamo, type Ctx } from "../../core/academic";
import {
  descargarHorarioICS,
  imprimirHorario,
  textoPaquetesParaCopiar,
} from "../../core/horarios/exportar";
import { calcularMetricas } from "../../core/horarios/motor";
import {
  BLOQUES_UDP,
  type OfertaAcademica,
  type RamoOferta,
  type SeccionOferta,
} from "../../core/horarios/types";
import type { Entrada } from "../../core/state";
import { claveCodigo, mapaMalla } from "../../importar/udp";
import { obtenerPeriodo } from "../../store/mutaciones";
import { toast } from "../../store/ui";
import { Boton, Insignia, Vacio } from "../../ui/primitives";
import { GrillaHorario } from "./GrillaHorario";
import { colorDeRamo, profesorLabDeSeccion, resumenBloques } from "./colores";

interface Props {
  ctx: Ctx;
  oferta: OfertaAcademica;
  onAsignarPaquete: (entradaUid: string, paquete: string | undefined) => void;
  onAbrirEnGenerador: (codigos: string[], seleccionManual: Record<string, string>) => void;
  onIrANotas: () => void;
  onIrAArmar: () => void;
}

interface RamoActualResuelto {
  entrada: Entrada;
  sigla: string;
  nombre: string;
  creditos: number;
  ramoOferta?: RamoOferta;
  seccion?: SeccionOferta;
}

export function HorarioActual({
  ctx,
  oferta,
  onAsignarPaquete,
  onAbrirEnGenerador,
  onIrANotas,
  onIrAArmar,
}: Props) {
  const [copiado, setCopiado] = useState(false);

  const periodoActual = useMemo(
    () => obtenerPeriodo(ctx.st, "regular", ctx.st.semestreActual),
    [ctx.st],
  );

  // Resolver cada ramo inscrito en Notas (Semestre actual) hacia la oferta académica y su sección guardada
  const ramosResueltos = useMemo<RamoActualResuelto[]>(() => {
    const entradas = periodoActual?.ramos ?? [];
    if (!entradas.length) return [];

    const ofertaPorClave = new Map<string, RamoOferta>();
    const seccionPorPaquete = new Map<string, { ramo: RamoOferta; sec: SeccionOferta }>();
    for (const r of oferta.ramos) {
      ofertaPorClave.set(claveCodigo(r.codigo), r);
      for (const s of r.secciones) {
        seccionPorPaquete.set(s.paquete, { ramo: r, sec: s });
      }
    }

    const mapa = mapaMalla(ctx.cur);
    const mallaAOferta = new Map<string, RamoOferta>();
    for (const [clave, mallaId] of mapa.porCodigo.entries()) {
      const r = ofertaPorClave.get(clave);
      if (r && !mallaAOferta.has(mallaId)) mallaAOferta.set(mallaId, r);
    }

    return entradas.map((entrada) => {
      const rMalla = ctx.cur.map[entrada.id];
      const sigla = entrada.siglaReal?.trim() || siglaRamo(ctx, entrada.id);
      const nombre = entrada.nombreReal?.trim() || nombreRamo(ctx, entrada.id);
      const creditos = entrada.creditos ?? rMalla?.creditos ?? 0;

      // 1. Si tiene paquete guardado, resolver directo
      if (entrada.paquete && seccionPorPaquete.has(entrada.paquete)) {
        const match = seccionPorPaquete.get(entrada.paquete)!;
        return {
          entrada,
          sigla: match.ramo.codigo,
          nombre: match.ramo.nombre,
          creditos: creditos || match.ramo.creditos,
          ramoOferta: match.ramo,
          seccion: match.sec,
        };
      }

      // 2. Buscar ramo en oferta por siglaReal o equivalencia de malla
      const ramoOferta =
        (entrada.siglaReal ? ofertaPorClave.get(claveCodigo(entrada.siglaReal)) : undefined) ??
        mallaAOferta.get(entrada.id) ??
        ofertaPorClave.get(claveCodigo(sigla));

      // Si solo tiene 1 sección en la oferta (ej. Práctica I), se puede pre-asociar visualmente solo si el usuario la elige o si viene guardada
      return {
        entrada,
        sigla: ramoOferta?.codigo ?? sigla,
        nombre: ramoOferta?.nombre ?? nombre,
        creditos: creditos || ramoOferta?.creditos || 0,
        ramoOferta,
        seccion: undefined,
      };
    });
  }, [periodoActual, oferta, ctx]);

  const seccionesActivas = useMemo(
    () => ramosResueltos.map((r) => r.seccion).filter((s): s is SeccionOferta => Boolean(s)),
    [ramosResueltos],
  );
  const codigosOrden = useMemo(() => ramosResueltos.map((r) => r.sigla), [ramosResueltos]);
  const metricas = useMemo(() => calcularMetricas(seccionesActivas, false), [seccionesActivas]);
  const totalCreditos = ramosResueltos.reduce((s, r) => s + r.creditos, 0);
  const sinSeccion = ramosResueltos.filter((r) => !r.seccion);

  const rangoTexto =
    metricas.ultimoBloque >= 0 && metricas.primerBloque < BLOQUES_UDP.length
      ? `${BLOQUES_UDP[metricas.primerBloque].inicio}–${BLOQUES_UDP[metricas.ultimoBloque].fin}`
      : null;

  const copiarPaquetes = async () => {
    if (!seccionesActivas.length) return;
    try {
      await navigator.clipboard.writeText(textoPaquetesParaCopiar(seccionesActivas, oferta.periodo));
      setCopiado(true);
      toast("Paquetes copiados al portapapeles");
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      toast("No se pudo copiar automáticamente", "error");
    }
  };

  if (ramosResueltos.length === 0) {
    return (
      <section className="card p-5">
        <Vacio
          icono={<CalendarClock className="size-5" />}
          titulo={`Aún no tienes ramos inscritos en Semestre ${ctx.st.semestreActual}`}
          accion={
            <div className="flex flex-wrap justify-center gap-2">
              <Boton variante="primario" tamano="sm" onClick={onIrAArmar}>
                Armar horario ahora
              </Boton>
              <Boton variante="secundario" tamano="sm" icono={<NotebookPen className="size-4" />} onClick={onIrANotas}>
                Ir a Notas
              </Boton>
            </div>
          }
        >
          Cuando lleves un horario a Notas desde <strong>Armar horario</strong> (o agregues ramos en Notas),
          aparecerá aquí tu horario semanal actual.
        </Vacio>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {/* ── Cabecera + grilla del horario actual ── */}
      <section className="card space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-[16px] font-extrabold text-fg">
              Mi horario actual · Semestre {ctx.st.semestreActual}
            </h2>
            <p className="text-[12.5px] text-fg-2 tabular">
              {ramosResueltos.length} {ramosResueltos.length === 1 ? "ramo en Notas" : "ramos en Notas"} ·{" "}
              <strong>{totalCreditos} créditos</strong>
              {seccionesActivas.length < ramosResueltos.length && (
                <span className="ml-1.5 text-warn">
                  ({sinSeccion.length} sin sección asignada)
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Boton
              variante="secundario"
              tamano="sm"
              icono={<SlidersHorizontal className="size-3.5" />}
              onClick={() => {
                const cods = ramosResueltos
                  .map((r) => r.ramoOferta?.codigo)
                  .filter((c): c is string => Boolean(c));
                const manual: Record<string, string> = {};
                for (const r of ramosResueltos) {
                  if (r.ramoOferta && r.seccion) manual[r.ramoOferta.codigo] = r.seccion.paquete;
                }
                onAbrirEnGenerador(cods, manual);
              }}
            >
              Editar en Armar horario
            </Boton>
            <Boton
              variante="fantasma"
              tamano="sm"
              icono={<NotebookPen className="size-3.5" />}
              onClick={onIrANotas}
            >
              Ir a Notas
            </Boton>
            {seccionesActivas.length > 0 && (
              <>
                <Boton
                  variante="secundario"
                  tamano="sm"
                  icono={copiado ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
                  onClick={() => void copiarPaquetes()}
                >
                  {copiado ? "Copiado" : "Copiar"}
                </Boton>
                <Boton
                  variante="fantasma"
                  tamano="sm"
                  icono={<Printer className="size-3.5" />}
                  onClick={() => imprimirHorario(seccionesActivas, oferta.periodo, ctx.cur.malla.carrera)}
                >
                  PDF
                </Boton>
                <Boton
                  variante="fantasma"
                  tamano="sm"
                  icono={<CalendarPlus className="size-3.5" />}
                  onClick={() => {
                    descargarHorarioICS(seccionesActivas, oferta.periodo);
                    toast("Calendario .ics descargado");
                  }}
                >
                  .ics
                </Boton>
              </>
            )}
          </div>
        </div>

        {/* Métricas del horario actual */}
        {seccionesActivas.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <Insignia tono={metricas.ventanas === 0 ? "ok" : "neutro"}>
              {metricas.ventanas} {metricas.ventanas === 1 ? "ventana" : "ventanas"}
            </Insignia>
            <Insignia tono="info">
              {metricas.diasConClases} {metricas.diasConClases === 1 ? "día" : "días"} con clases
            </Insignia>
            {metricas.viernesLibre && <Insignia tono="ok">Viernes libre</Insignia>}
            {metricas.lunesLibre && <Insignia tono="ok">Lunes libre</Insignia>}
            {rangoTexto && <Insignia tono="neutro">{rangoTexto}</Insignia>}
          </div>
        )}

        {/* Grilla del horario actual (solo lectura: sin bloqueos) */}
        <GrillaHorario
          secciones={seccionesActivas}
          codigosOrden={codigosOrden}
          bloquesBloqueados={[]}
          onToggleBloqueo={() => {}}
          ignorarAyudantiaOpcional={false}
        />
      </section>

      {/* ── Ramos inscritos en Notas y su sección asignada ── */}
      <section className="card p-4 sm:p-5">
        <h3 className="text-[14.5px] font-bold text-fg">
          Secciones inscritas ({seccionesActivas.length}/{ramosResueltos.length})
        </h3>
        <p className="mt-0.5 text-[12px] text-fg-3">
          Si agregaste un ramo directo en Notas, elige aquí tu sección para verlo en la grilla.
        </p>

        <div className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {ramosResueltos.map((item) => {
            const color = colorDeRamo(codigosOrden, item.sigla);
            const seccionesOpciones = item.ramoOferta?.secciones.filter((s) =>
              /carrera/i.test(s.categoria),
            );
            const opciones =
              seccionesOpciones && seccionesOpciones.length > 0
                ? seccionesOpciones
                : (item.ramoOferta?.secciones ?? []);

            return (
              <div
                key={item.entrada.uid}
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
                        {item.sigla}
                      </span>
                      <span className="text-[13px] font-bold text-fg">{item.nombre}</span>
                      <Insignia tono="neutro">{item.creditos} cr</Insignia>
                    </div>
                    {item.seccion ? (
                      <p className="mt-0.5 text-[12px] text-fg-2">
                        {item.seccion.profesor || "Docente por definir"}
                        {profesorLabDeSeccion(item.seccion.bloques) && (
                          <span> · Lab: {profesorLabDeSeccion(item.seccion.bloques)}</span>
                        )}{" "}
                        ·{" "}
                        <span className="font-mono text-[11px] text-fg-3">
                          {resumenBloques(item.seccion.bloques)}
                        </span>
                      </p>
                    ) : (
                      <p className="mt-0.5 text-[11.5px] text-fg-3">
                        {opciones.length > 0
                          ? "Elige tu sección a la derecha para ver este ramo en la grilla."
                          : "Este ramo no figura en la oferta académica cargada."}
                      </p>
                    )}
                  </div>
                </div>

                {opciones.length > 0 && (
                  <select
                    aria-label={`Sección de ${item.nombre}`}
                    value={item.seccion?.paquete ?? ""}
                    onChange={(e) => onAsignarPaquete(item.entrada.uid, e.target.value || undefined)}
                    className="w-full min-w-0 rounded-xl border border-line-strong bg-surface-2 px-2.5 py-1.5 text-[12px] font-semibold text-fg sm:w-auto sm:max-w-[260px]"
                  >
                    <option value="">Elegir sección…</option>
                    {opciones.map((sec) => (
                      <option key={sec.paquete} value={sec.paquete}>
                        {sec.seccion} · {sec.paquete}
                        {sec.profesor ? ` (${sec.profesor.split(" ")[0]})` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
