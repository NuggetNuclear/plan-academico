import { FileDown, Printer } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { construirMallaPDF, OPCIONES_DEFECTO, type OpcionesExportar } from "../../lib/exportarMalla";
import { useCtx } from "../../store/app";
import { escribirLocal, leerLocal, toast } from "../../store/ui";
import { CabeceraModal, Modal } from "../../ui/overlays";
import { Boton, Interruptor, Segmentado } from "../../ui/primitives";

const CLAVE = "exportarMalla.opciones";
// A4 horizontal a 96 ppp.
const ANCHO = 1123;
const ALTO = 794;

function leerOpciones(): OpcionesExportar {
  try {
    return { ...OPCIONES_DEFECTO, ...JSON.parse(leerLocal(CLAVE) ?? "{}") };
  } catch {
    return OPCIONES_DEFECTO;
  }
}

const INTERRUPTORES: { clave: Exclude<keyof OpcionesExportar, "nombre" | "ahorroTinta">; etiqueta: string; descripcion: string }[] = [
  { clave: "resumen", etiqueta: "Resumen de avance", descripcion: "% de la carrera, créditos, ramos y PPA" },
  { clave: "notas", etiqueta: "Notas finales", descripcion: "La nota de cada ramo cursado" },
  { clave: "semestreAprobacion", etiqueta: "Semestre de aprobación", descripcion: "S1, S2, Convalidado…" },
  { clave: "siglas", etiqueta: "Siglas", descripcion: "El código de cada ramo" },
  { clave: "tipos", etiqueta: "Colores por escuela", descripcion: "Plan Común, CIT, Industrial, Ciencias Básicas, Inglés y FG" },
  { clave: "progresoSemestre", etiqueta: "Progreso por semestre", descripcion: "Barra de avance en cada columna" },
  { clave: "rutaCritica", etiqueta: "Ruta crítica", descripcion: "La cadena que define tu egreso" },
];

export function ExportarMalla({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const ctx = useCtx();
  const [o, setO] = useState<OpcionesExportar>(leerOpciones);
  const iframe = useRef<HTMLIFrameElement>(null);
  const marco = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(0.5);

  const pdf = useMemo(() => construirMallaPDF(ctx, o), [ctx, o]);

  useEffect(() => escribirLocal(CLAVE, JSON.stringify(o)), [o]);

  // La vista previa es la hoja real reducida al ancho disponible.
  useEffect(() => {
    const el = marco.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setEscala(el.clientWidth / ANCHO));
    ro.observe(el);
    return () => ro.disconnect();
  }, [abierto]);

  const set = <K extends keyof OpcionesExportar>(k: K, v: OpcionesExportar[K]) => setO((p) => ({ ...p, [k]: v }));

  const imprimir = () => {
    const w = iframe.current?.contentWindow;
    if (!w) return toast("No se pudo preparar el PDF. Intenta de nuevo.", "error");
    // El nombre sugerido del archivo sale del título de la página principal.
    const previo = document.title;
    document.title = pdf.titulo;
    try {
      w.focus();
      w.print();
    } finally {
      setTimeout(() => (document.title = previo), 1000);
    }
  };

  return (
    <Modal abierto={abierto} onCerrar={onCerrar} etiqueta="Exportar malla en PDF" ancho="2xl">
      <CabeceraModal icono={<FileDown className="size-5" />} sobretitulo="Mi malla" titulo="Exportar avance en PDF" onCerrar={onCerrar}>
        Una hoja horizontal con tu malla y tu progreso. Elige qué mostrar y guárdala como PDF desde el diálogo de impresión.
      </CabeceraModal>

      <div className="grid gap-5 px-6 pt-5 pb-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="exp-nombre">
              Tu nombre <span className="font-normal text-fg-3">(opcional)</span>
            </label>
            <input id="exp-nombre" className="input" placeholder="Aparece como título" value={o.nombre} maxLength={60} onChange={(e) => set("nombre", e.target.value)} />
          </div>

          <div>
            <p className="label">Impresión</p>
            <Segmentado<"color" | "tinta">
              etiqueta="Estilo de impresión"
              valor={o.ahorroTinta ? "tinta" : "color"}
              onChange={(v) => set("ahorroTinta", v === "tinta")}
              opciones={[
                { valor: "color", etiqueta: "A color" },
                { valor: "tinta", etiqueta: "Ahorro de tinta", title: "Sin rellenos: el estado se lee por el borde y el ícono" },
              ]}
            />
          </div>

          <fieldset className="space-y-1">
            <legend className="label">Qué mostrar</legend>
            {INTERRUPTORES.map((x) => (
              <div key={x.clave} className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-1">
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold">{x.etiqueta}</span>
                  <span className="block text-[11.5px] text-fg-3">{x.descripcion}</span>
                </span>
                <Interruptor checked={o[x.clave]} onChange={(v) => set(x.clave, v)} etiqueta={<span className="sr-only">{x.etiqueta}</span>} />
              </div>
            ))}
          </fieldset>

          <div className="flex flex-col gap-2 pt-1">
            <Boton variante="primario" icono={<Printer className="size-4" />} onClick={imprimir}>
              Guardar como PDF
            </Boton>
            <Boton variante="fantasma" tamano="sm" onClick={() => setO({ ...OPCIONES_DEFECTO, nombre: o.nombre })}>
              Restablecer opciones
            </Boton>
          </div>
          <p className="text-[11.5px] leading-relaxed text-fg-3">
            En el diálogo elige <strong>Guardar como PDF</strong> como destino. Si ves encabezados con la fecha o la dirección, desactiva <em>Encabezados y pies de página</em>.
          </p>
        </div>

        <div className="min-w-0 lg:sticky lg:top-0 lg:self-start">
          <p className="label">Vista previa · A4 horizontal</p>
          <div ref={marco} className="relative w-full overflow-hidden rounded-xl bg-surface-3 ring-1 ring-line" style={{ height: ALTO * escala }}>
            <iframe
              ref={iframe}
              title="Vista previa del PDF de la malla"
              srcDoc={pdf.html}
              className="absolute top-0 left-0 origin-top-left border-0 bg-white"
              style={{ width: ANCHO, height: ALTO, transform: `scale(${escala})` }}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
