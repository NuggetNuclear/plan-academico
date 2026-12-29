import {
  BarChart3,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  CircleHelp,
  Contrast,
  FlaskConical,
  Grid3x3,
  GraduationCap,
  Home,
  Laptop,
  Menu,
  Moon,
  NotebookPen,
  Palette,
  Search,
  Settings,
  Sparkles,
  Sun,
  Undo2,
  UserRound,
  X,
} from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from "react";
import { PRESETS_ACENTO, textoSobreFondo } from "../core/tema";
import { MALLAS_DISPONIBLES, opcionMalla, useApp } from "../store/app";
import { useUI, toast, type Tema, type Vista } from "../store/ui";
import { Inicio } from "../views/Inicio";
import { estadoSync, useSync } from "../sync/useSync";
import { OpcionMenu, Popover } from "./overlays";
import { BotonIcono, cx } from "./primitives";

interface ItemNav {
  vista: Vista;
  titulo: string;
  corto: string;
  icono: ComponentType<{ className?: string }>;
  descripcion: string;
}

export const NAV: ItemNav[] = [
  { vista: "inicio", titulo: "Inicio", corto: "Inicio", icono: Home, descripcion: "Lo que viene, tu avance y tu situación académica" },
  { vista: "notas", titulo: "Notas", corto: "Notas", icono: NotebookPen, descripcion: "Registra notas y configura las evaluaciones de cada ramo" },
  { vista: "horarios", titulo: "Horarios", corto: "Horarios", icono: CalendarClock, descripcion: "Arma tu horario sin topes y simula tu toma de ramos" },
  { vista: "agenda", titulo: "Agenda", corto: "Agenda", icono: CalendarDays, descripcion: "Tus evaluaciones por fecha y exportación al calendario" },
  { vista: "malla", titulo: "Mi malla", corto: "Malla", icono: Grid3x3, descripcion: "Marca lo que aprobaste y lo que cursas" },
  { vista: "planificacion", titulo: "Plan de carrera", corto: "Plan", icono: CalendarRange, descripcion: "El resto de tu carrera, semestre a semestre" },
  { vista: "simulaciones", titulo: "Simulaciones", corto: "Simular", icono: FlaskConical, descripcion: "Prueba notas y PPA sin tocar tus registros" },
  { vista: "estadisticas", titulo: "Estadísticas", corto: "Estad.", icono: BarChart3, descripcion: "Evolución del PPA y distribución de notas" },
  { vista: "configuracion", titulo: "Configuración", corto: "Ajustes", icono: Settings, descripcion: "Datos académicos, importar y respaldar, apariencia" },
  { vista: "ayuda", titulo: "Ayuda", corto: "Ayuda", icono: CircleHelp, descripcion: "Cómo funciona y reglas de tu carrera" },
];

/** Grupos de la navegación: sirven para ubicarse, sin submenús. */
const GRUPOS: { titulo: string; vistas: Vista[] }[] = [
  { titulo: "Día a día", vistas: ["inicio", "notas", "horarios", "agenda"] },
  { titulo: "Mi carrera", vistas: ["malla", "planificacion", "simulaciones", "estadisticas"] },
  { titulo: "Utilidades", vistas: ["configuracion", "ayuda"] },
];
/** Accesos de la barra inferior del celular; el resto vive en Menú. */
const EN_BARRA: Vista[] = ["inicio", "notas", "horarios", "agenda"];
const itemDe = (v: Vista) => NAV.find((n) => n.vista === v)!;

const VISTAS: Record<Vista, ComponentType> = {
  inicio: Inicio,
  malla: lazy(() => import("../views/Malla").then((m) => ({ default: m.Malla }))),
  notas: lazy(() => import("../views/Notas").then((m) => ({ default: m.Notas }))),
  horarios: lazy(() => import("../views/Horarios").then((m) => ({ default: m.Horarios }))),
  agenda: lazy(() => import("../views/Agenda").then((m) => ({ default: m.Agenda }))),
  simulaciones: lazy(() => import("../views/Simulaciones").then((m) => ({ default: m.Simulaciones }))),
  configuracion: lazy(() => import("../views/Configuracion").then((m) => ({ default: m.Configuracion }))),
  planificacion: lazy(() => import("../views/Planificacion").then((m) => ({ default: m.Planificacion }))),
  estadisticas: lazy(() => import("../views/Estadisticas").then((m) => ({ default: m.Estadisticas }))),
  ayuda: lazy(() => import("../views/Ayuda").then((m) => ({ default: m.Ayuda }))),
};

function Marca({ compacta }: { compacta?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 px-1">
      <span className="hero grid size-9 shrink-0 place-items-center rounded-xl shadow-soft">
        <GraduationCap className="size-5" />
      </span>
      {!compacta && (
        <span className="leading-tight">
          <span className="block text-[16px] font-extrabold tracking-tight">Mi Carrera</span>
          <span className="block text-[11px] font-semibold text-fg-3">Planner UDP</span>
        </span>
      )}
    </div>
  );
}

function PuntoSync({ tono }: { tono: string }) {
  return <span aria-hidden="true" className={cx("size-1.5 shrink-0 rounded-full", tono === "ok" ? "bg-ok" : tono === "warn" ? "bg-warn" : "bg-fg-3")} />;
}

function BotonCuenta({ compacta, onAbrir }: { compacta: boolean; onAbrir?: () => void }) {
  const setCuenta = useUI((s) => s.setCuenta);
  const sync = useSync();
  const usuario = sync.usuario;
  const estado = estadoSync(sync);
  return (
    <button
      type="button"
      onClick={() => {
        onAbrir?.();
        setCuenta(true);
      }}
      className={cx("flex w-full items-center gap-2.5 rounded-2xl bg-surface-2 p-2.5 text-left transition-colors hover:bg-surface-3", compacta && "justify-center p-2")}
      title="Mi cuenta y mis datos"
      aria-label={compacta ? "Mi cuenta y mis datos" : undefined}
    >
      <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-accent-soft text-accent">
        {usuario?.foto ? <img src={usuario.foto} alt="" className="size-full object-cover" referrerPolicy="no-referrer" /> : <UserRound className="size-4" />}
      </span>
      {!compacta && (
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-bold">{usuario?.nombre ?? "Mi cuenta"}</span>
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-fg-3">
            <PuntoSync tono={estado.tono} />
            {estado.texto}
          </span>
        </span>
      )}
    </button>
  );
}

/** Destinos agrupados: los usan el lateral de escritorio y el menú del celular. */
function ListaNav({ compacta = false, onElegir }: { compacta?: boolean; onElegir?: () => void }) {
  const vista = useUI((s) => s.vista);
  const irA = useUI((s) => s.irA);
  return (
    <>
      {GRUPOS.map((g) => (
        <div key={g.titulo} role="group" aria-label={g.titulo} className="flex flex-col gap-0.5">
          {!compacta && <p aria-hidden="true" className="px-3 pt-3 pb-1 text-[12px] font-semibold text-fg-3">{g.titulo}</p>}
          {g.vistas.map(itemDe).map((it) => {
            const activo = vista === it.vista;
            const Icono = it.icono;
            return (
              <a
                key={it.vista}
                href={"#" + it.vista}
                onClick={(e) => {
                  e.preventDefault();
                  onElegir?.();
                  irA(it.vista);
                }}
                aria-current={activo ? "page" : undefined}
                aria-label={compacta ? it.titulo : undefined}
                title={compacta ? it.titulo : it.descripcion}
                className={cx(
                  "group flex min-h-11 items-center gap-3 rounded-2xl px-1.5 py-1.5 text-[14px] font-semibold transition-colors",
                  compacta && "justify-center px-0",
                  activo ? "bg-accent-soft text-accent" : "text-fg-2 hover:bg-surface-2 hover:text-fg",
                )}
              >
                <span className={cx("grid size-8 shrink-0 place-items-center rounded-xl transition-colors", activo ? "bg-accent text-accent-fg" : "text-fg-3 group-hover:text-fg")}>
                  <Icono className="size-[18px]" />
                </span>
                {!compacta && <span>{it.titulo}</span>}
              </a>
            );
          })}
        </div>
      ))}
    </>
  );
}

function Lateral() {
  const compacta = useUI((s) => s.lateralCompacta);
  const setCompacta = useUI((s) => s.setLateralCompacta);
  return (
    <aside
      className={cx(
        "sticky top-3 m-3 mr-0 hidden h-[calc(100dvh-1.5rem)] shrink-0 flex-col gap-3 overflow-y-auto rounded-[1.6rem] bg-surface px-3 py-4 shadow-soft transition-[width] duration-200 lg:flex",
        compacta ? "w-[76px]" : "w-[244px]",
      )}
      aria-label="Navegación principal"
    >
      <div className={cx("flex items-center", compacta ? "flex-col gap-3" : "justify-between")}>
        <Marca compacta={compacta} />
        <BotonIcono tamano="sm" etiqueta={compacta ? "Expandir barra lateral" : "Contraer barra lateral"} onClick={() => setCompacta(!compacta)}>
          {compacta ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
        </BotonIcono>
      </div>
      <nav className="flex flex-1 flex-col gap-1" aria-label="Navegación lateral">
        <ListaNav compacta={compacta} />
      </nav>
      <BotonCuenta compacta={compacta} />
    </aside>
  );
}

/** Menú del celular: los mismos grupos que el lateral, en un cajón modal (fondo inerte, Escape cierra). */
function Cajon({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal?.();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog
      ref={ref}
      aria-label="Menú"
      onCancel={(e) => {
        e.preventDefault();
        onCerrar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
      className="m-0 h-dvh max-h-none w-[min(320px,88vw)] max-w-none border-0 bg-transparent p-0 text-fg backdrop:bg-black/50 backdrop:backdrop-blur-[3px]"
    >
      {abierto && (
        <div className="animar-entrada flex h-full flex-col gap-3 overflow-y-auto rounded-r-[1.75rem] bg-surface px-3 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between">
            <Marca />
            <BotonIcono etiqueta="Cerrar menú" onClick={onCerrar}>
              <X className="size-5" />
            </BotonIcono>
          </div>
          <nav className="flex flex-1 flex-col gap-1" aria-label="Menú de navegación">
            <ListaNav onElegir={onCerrar} />
          </nav>
          <BotonCuenta compacta={false} onAbrir={onCerrar} />
        </div>
      )}
    </dialog>
  );
}

function SelectorTema() {
  const tema = useUI((s) => s.tema);
  const setTema = useUI((s) => s.setTema);
  const apariencia = useUI((s) => s.apariencia);
  const setApariencia = useUI((s) => s.setApariencia);
  const irA = useUI((s) => s.irA);
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const prefiereOscuro = typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches;
  const oscuro = tema === "oscuro" || (tema === "sistema" && prefiereOscuro);
  const opciones: { valor: Tema; texto: string; icono: React.ReactNode }[] = [
    { valor: "claro", texto: "Claro", icono: <Sun className="size-4" aria-hidden="true" /> },
    { valor: "oscuro", texto: "Oscuro", icono: <Moon className="size-4" aria-hidden="true" /> },
    { valor: "sistema", texto: "Sistema", icono: <Laptop className="size-4" aria-hidden="true" /> },
  ];
  const esAmoled = apariencia.superficie === "amoled";
  const esAltoContraste = apariencia.superficie === "alto-contraste";

  return (
    <>
      <BotonIcono ref={ref} etiqueta="Cambiar tema y colores" onClick={() => setAbierto((v) => !v)} aria-haspopup="dialog" aria-expanded={abierto}>
        {oscuro ? <Moon className="size-[18px]" /> : <Sun className="size-[18px]" />}
      </BotonIcono>
      <Popover ancla={ref} abierto={abierto} onCerrar={() => setAbierto(false)} ancho={284} className="p-3">
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-[11px] font-bold tracking-wide text-fg-3 uppercase">Modo</p>
            <div role="group" aria-label="Modo de color" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
              {opciones.map((o) => {
                const activo = tema === o.valor;
                return (
                  <button
                    key={o.valor}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => setTema(o.valor)}
                    className={cx(
                      "flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-semibold transition-colors",
                      activo ? "bg-surface text-fg shadow-soft" : "text-fg-2 hover:text-fg",
                    )}
                  >
                    {o.icono}
                    <span>{o.texto}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[11px] font-bold tracking-wide text-fg-3 uppercase">Color de acento</p>
              {apariencia.acento === "personalizado" && (
                <span className="text-[11px] font-semibold text-accent">Personalizado</span>
              )}
            </div>
            <div role="group" aria-label="Color de acento rápido" className="grid grid-cols-4 justify-items-center gap-1.5 sm:grid-cols-8">
              {PRESETS_ACENTO.map((preset) => {
                const color = oscuro ? preset.oscuro : preset.claro;
                const activo = apariencia.acento === preset.id;
                const fgCheck = textoSobreFondo(color);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-label={`Acento ${preset.nombre}`}
                    aria-pressed={activo}
                    title={preset.nombre}
                    onClick={() => setApariencia({ acento: preset.id })}
                    style={{ backgroundColor: color, color: fgCheck }}
                    className={cx(
                      "grid size-7 place-items-center rounded-full transition-transform hover:scale-110",
                      activo && "ring-2 ring-fg ring-offset-2 ring-offset-surface",
                    )}
                  >
                    {activo && <Check aria-hidden="true" className="size-3.5 stroke-[3]" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 border-t border-line pt-2.5">
            <button
              type="button"
              aria-pressed={esAmoled}
              onClick={() => {
                if (esAmoled) {
                  setApariencia({ superficie: "estandar" });
                } else {
                  setApariencia({ superficie: "amoled" });
                  if (!oscuro) setTema("oscuro");
                }
              }}
              className={cx(
                "flex min-h-9 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
                esAmoled
                  ? "border-accent-line bg-accent-soft text-accent"
                  : "border-line bg-surface-2 text-fg-2 hover:bg-surface-3 hover:text-fg",
              )}
            >
              <Sparkles aria-hidden="true" className="size-3.5 shrink-0" />
              <span>AMOLED</span>
            </button>
            <button
              type="button"
              aria-pressed={esAltoContraste}
              onClick={() =>
                setApariencia({ superficie: esAltoContraste ? "estandar" : "alto-contraste" })
              }
              className={cx(
                "flex min-h-9 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
                esAltoContraste
                  ? "border-accent-line bg-accent-soft text-accent"
                  : "border-line bg-surface-2 text-fg-2 hover:bg-surface-3 hover:text-fg",
              )}
            >
              <Contrast aria-hidden="true" className="size-3.5 shrink-0" />
              <span>Alto contraste</span>
            </button>
          </div>

          <div className="border-t border-line pt-2">
            <button
              type="button"
              onClick={() => {
                setAbierto(false);
                irA("configuracion", "apariencia");
              }}
              className="flex min-h-9 w-full items-center justify-center gap-2 rounded-xl bg-surface-2 px-3 py-1.5 text-[12.5px] font-semibold text-fg transition-colors hover:bg-surface-3"
            >
              <Palette aria-hidden="true" className="size-4 text-accent" />
              <span>Personalizar colores…</span>
            </button>
          </div>
        </div>
      </Popover>
    </>
  );
}

const PILDORA = "inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-[12px] font-semibold text-fg-2 shadow-soft";

function SelectorMalla() {
  const mallaId = useApp((s) => s.mallaId);
  const malla = useApp((s) => s.malla);
  const cambiando = useApp((s) => s.cambiandoMalla);
  const cambiarMalla = useApp((s) => s.cambiarMalla);
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const actual = opcionMalla(mallaId);
  const totalCreditos = malla ? malla.ramos.reduce((s, r) => s + r.creditos, 0) : 0;

  return (
    <>
      <button
        ref={ref}
        type="button"
        disabled={cambiando}
        onClick={() => setAbierto((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-label={`Malla activa: ${actual.nombre}. Cambiar malla`}
        title="Malla activa — clic para cambiar"
        className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-ok/30 bg-ok-soft px-3 py-1 text-[12px] font-bold text-ok shadow-soft transition-colors hover:bg-ok-soft/80 disabled:opacity-60"
      >
        <CheckCircle2 aria-hidden="true" className="size-3.5 shrink-0" />
        <span className="truncate">{actual.nombreCorto}</span>
        <ChevronDown aria-hidden="true" className={cx("size-3.5 shrink-0 transition-transform", abierto && "rotate-180")} />
      </button>
      <Popover ancla={ref} abierto={abierto} onCerrar={() => setAbierto(false)} ancho={296}>
        <div className="px-2.5 pt-2 pb-2">
          <p className="text-[11px] font-bold tracking-wide text-ok uppercase">Malla activa</p>
          <p className="mt-0.5 text-[13px] font-bold text-fg">{actual.nombre}</p>
          {malla && (
            <p className="mt-0.5 text-[11.5px] text-fg-2">
              {malla.semestresObjetivo} semestres · {malla.ramos.length} ramos · {totalCreditos} créditos
            </p>
          )}
        </div>
        <div className="border-t border-line pt-1.5">
          {MALLAS_DISPONIBLES.map((op) => {
            const activa = op.id === mallaId;
            return (
              <OpcionMenu
                key={op.id}
                icono={activa ? <Check className="text-ok" /> : <span className="block size-4" aria-hidden="true" />}
                activo={activa}
                descripcion={op.descripcion}
                onClick={async () => {
                  setAbierto(false);
                  if (activa) return;
                  const ok = await cambiarMalla(op.id);
                  if (ok) toast(`Malla activa cambiada a ${op.nombre}`);
                  else toast(`No se pudo cargar ${op.nombre}. Inténtalo de nuevo.`, "error");
                }}
              >
                {op.nombre}
              </OpcionMenu>
            );
          })}
        </div>
        <p className="mt-1 border-t border-line px-2.5 pt-2 pb-1 text-[11px] text-fg-3">
          Cada malla guarda su propio avance por separado en este navegador.
        </p>
      </Popover>
    </>
  );
}

function Encabezado() {
  const vista = useUI((s) => s.vista);
  const setPaleta = useUI((s) => s.setPaleta);
  const malla = useApp((s) => s.malla);
  const sem = useApp((s) => s.st.semestreActual);
  const puedeDeshacer = useApp((s) => s.pilaDeshacer.length > 0);
  const ultimo = useApp((s) => s.pilaDeshacer.at(-1)?.etiqueta);
  const estado = estadoSync(useSync());
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <header className="sticky top-0 z-30 bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto max-w-[1400px] px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 sm:px-6 lg:px-8 lg:pt-5">
        <div className="flex items-center gap-1 sm:gap-3">
          <div className="lg:hidden">
            <Marca compacta />
          </div>
          <div className="min-w-0 flex-1 pl-1 lg:pl-0">
            <h1 title={itemDe(vista).titulo} className="truncate whitespace-nowrap text-[18px] leading-tight font-extrabold tracking-tight sm:text-2xl">{itemDe(vista).titulo}</h1>
            <p className="mt-0.5 hidden truncate text-[12.5px] font-medium text-fg-2 sm:block">{itemDe(vista).descripcion}</p>
            <div className="mt-1.5 hidden flex-wrap items-center gap-2 md:flex">
              {malla && (
                <span className={PILDORA}>
                  {malla.siglaUniversidad ?? malla.universidad} · Semestre {sem}
                </span>
              )}
              <span className={PILDORA}>
                <PuntoSync tono={estado.tono} />
                {estado.texto}
              </span>
            </div>
          </div>
          <div className="hidden sm:block">
            <SelectorMalla />
          </div>
          <button
            type="button"
            onClick={() => setPaleta(true)}
            className="hidden h-10 items-center gap-2 rounded-full bg-surface px-4 text-[13px] font-medium text-fg-3 shadow-soft transition-colors hover:text-fg-2 md:flex"
          >
            <Search className="size-4" />
            <span>Buscar ramo o acción</span>
            <kbd className="ml-4 rounded-md bg-surface-2 px-1.5 font-mono text-[10.5px]">{mac ? "⌘" : "Ctrl"} K</kbd>
          </button>
          <div className="md:hidden">
            <BotonIcono etiqueta="Buscar" onClick={() => setPaleta(true)}>
              <Search className="size-[18px]" />
            </BotonIcono>
          </div>
          <div className={cx(!puedeDeshacer && "hidden sm:block")}>
            <BotonIcono
              etiqueta={puedeDeshacer ? `Deshacer: ${ultimo}` : "Nada que deshacer"}
              disabled={!puedeDeshacer}
              onClick={() => {
                const e = useApp.getState().deshacer();
                if (e) toast(`Deshecho: ${e}`, "info");
              }}
            >
              <Undo2 className="size-[18px]" />
            </BotonIcono>
          </div>
          <SelectorTema />
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 sm:hidden">
          <SelectorMalla />
          {malla && (
            <span className={PILDORA}>
              {malla.siglaUniversidad ?? malla.universidad} · Semestre {sem}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}

/** Barra inferior flotante del celular: tres accesos frecuentes y Menú. */
function NavMovil() {
  const vista = useUI((s) => s.vista);
  const irA = useUI((s) => s.irA);
  const [menu, setMenu] = useState(false);
  const fueraDeBarra = !EN_BARRA.includes(vista);
  return (
    <>
      <nav
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 grid grid-cols-5 gap-1 rounded-[1.6rem] bg-surface/90 p-1.5 shadow-pop backdrop-blur-xl lg:hidden"
        aria-label="Navegación móvil"
      >
        {EN_BARRA.map(itemDe).map((it) => {
          const Icono = it.icono;
          const activo = vista === it.vista;
          return (
            <a
              key={it.vista}
              href={"#" + it.vista}
              onClick={(e) => {
                e.preventDefault();
                irA(it.vista);
              }}
              aria-current={activo ? "page" : undefined}
              className={cx("flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-[1.2rem] text-[11px] font-semibold transition-colors", activo ? "bg-accent-soft text-accent" : "text-fg-3")}
            >
              <Icono className="size-5" />
              {it.corto}
            </a>
          );
        })}
        <button
          type="button"
          onClick={() => setMenu(true)}
          aria-haspopup="dialog"
          aria-expanded={menu}
          aria-label={fueraDeBarra ? `Menú, estás en ${itemDe(vista).titulo}` : "Menú"}
          className={cx("flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-[1.2rem] text-[11px] font-semibold", fueraDeBarra ? "text-accent" : "text-fg-3")}
        >
          <Menu className="size-5" />
          Menú
        </button>
      </nav>
      <Cajon abierto={menu} onCerrar={() => setMenu(false)} />
    </>
  );
}

function Pie() {
  const irA = useUI((s) => s.irA);
  const enlace = "inline-flex items-center justify-center rounded-full px-2.5 py-1 font-semibold transition-colors hover:bg-surface hover:text-fg";
  return (
    <footer className="mx-auto mt-12 max-w-[1400px] px-4 pt-6 pb-28 text-[12.5px] text-fg-3 sm:px-6 lg:px-8 lg:pb-8">
      <div className="flex flex-col items-center gap-3 border-t border-line/60 pt-5 text-center md:flex-row md:items-center md:justify-between md:text-left">
        <p className="max-w-xl leading-relaxed">
          Herramienta de orientación: confirma siempre la oferta y las reglas vigentes con tu universidad. Tus datos se guardan en este navegador.
        </p>
        <nav aria-label="Enlaces del pie" className="flex flex-wrap items-center justify-center gap-x-1 gap-y-1 md:justify-end">
          <button type="button" className={enlace} onClick={() => irA("ayuda")}>
            Cómo se calcula todo
          </button>
          <a className={enlace} href="./privacidad.html">
            Privacidad
          </a>
          <a className={enlace} href="./terminos.html">
            Términos de uso
          </a>
        </nav>
      </div>
    </footer>
  );
}

export function Shell() {
  const vista = useUI((s) => s.vista);
  const Vista = VISTAS[vista];
  const main = useRef<HTMLElement>(null);
  const anterior = useRef(vista);
  useEffect(() => {
    document.title = `${itemDe(vista).titulo} · Planner académico`;
    if (anterior.current !== vista) {
      main.current?.focus();
      window.scrollTo(0, 0);
      anterior.current = vista;
    }
  }, [vista]);
  return (
    <div className="flex min-h-dvh">
      <a href="#contenido" className="skip-link" onClick={(e) => { e.preventDefault(); main.current?.focus(); main.current?.scrollIntoView(); }}>Saltar al contenido</a>
      <Lateral />
      <div className="min-w-0 flex-1">
        <Encabezado />
        <main ref={main} id="contenido" tabIndex={-1} aria-label={itemDe(vista).titulo} key={vista} className="animar-fundido mx-auto max-w-[1400px] px-4 pt-4 focus-visible:!outline-none sm:px-6 lg:px-8 lg:pt-5">
          <Suspense fallback={<p role="status" className="py-8 text-center text-fg-2">Cargando sección…</p>}>
            <Vista />
          </Suspense>
        </main>
        <Pie />
      </div>
      <NavMovil />
    </div>
  );
}
