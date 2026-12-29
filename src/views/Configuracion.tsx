import { Check, CheckCircle2, DatabaseBackup, Download, IdCard, Laptop, Layers, Moon, Palette, RefreshCw, Share, SquarePlus, Sun } from "lucide-react";
import { useState } from "react";
import { MALLAS_DISPONIBLES, opcionMalla, useApp } from "../store/app";
import { INICIOS_AL_ABRIR, toast, useUI, type InicioAlAbrir, type Tema } from "../store/ui";
import { buscarActualizacion, formaInstalar, instalar, usePWA } from "../pwa";
import { Boton, Insignia, Interruptor, PanelPestana, Pestanas, Tarjeta, cx } from "../ui/primitives";
import { DatosDelDispositivo } from "./Cuenta";
import { TusDatos } from "./malla/TusDatos";

type Pestana = "datos" | "respaldo" | "apariencia";
/** La pestaña elegida se conserva al cambiar de sección durante la sesión. */
let recordada: Pestana = "datos";

/** Instalar como app: botón propio donde el navegador lo permite, pasos para iPhone y el resto. */
function InstalarApp() {
  const forma = usePWA(formaInstalar);
  return (
    <Tarjeta>
      <h2 className="text-[15px] font-bold">Instalar la app</h2>
      {forma === "instalada" ? (
        <p className="mt-2 flex items-center gap-2 text-[13.5px] text-fg-2">
          <CheckCircle2 aria-hidden="true" className="size-5 text-ok" />
          Ya la estás usando como app. Funciona sin conexión y se actualiza sola.
        </p>
      ) : (
        <>
          <p className="mt-0.5 text-[13px] text-fg-2">Ábrela desde tu pantalla de inicio como cualquier app, a pantalla completa y sin conexión.</p>
          {forma === "boton" ? (
            <Boton className="mt-3" variante="primario" icono={<Download className="size-4" />} onClick={() => void instalar()}>
              Instalar
            </Boton>
          ) : forma === "ios" ? (
            <ol className="mt-3 space-y-2 text-[13.5px]">
              <li className="flex items-center gap-2">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-[12px] font-bold text-accent">1</span>
                Abre esta página en Safari y toca <Share aria-label="Compartir" className="inline size-4" /> Compartir.
              </li>
              <li className="flex items-center gap-2">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-[12px] font-bold text-accent">2</span>
                Elige <SquarePlus aria-hidden="true" className="inline size-4" /> «Agregar a inicio».
              </li>
            </ol>
          ) : (
            <p className="mt-3 rounded-2xl bg-surface-2 px-4 py-3 text-[13px] text-fg-2">
              Busca «Instalar app» o «Agregar a la pantalla de inicio» en el menú de tu navegador. En Firefox de escritorio no está disponible.
            </p>
          )}
        </>
      )}
    </Tarjeta>
  );
}

function Actualizaciones() {
  const [buscando, setBuscando] = useState(false);
  const buscar = async () => {
    setBuscando(true);
    const r = await buscarActualizacion();
    setBuscando(false);
    if (r === "al-dia") toast("Ya tienes la versión más reciente.");
    else if (r === "error") toast("No se pudo buscar. Revisa tu conexión e inténtalo de nuevo.", "error");
    else if (r === "sin-sw") toast("Las actualizaciones solo se buscan en la app publicada.", "info");
    // "nueva": el aviso con el botón «Actualizar» lo muestra el service worker.
  };
  return (
    <Tarjeta>
      <h2 className="text-[15px] font-bold">Actualizaciones</h2>
      <p className="mt-0.5 text-[13px] text-fg-2">La app busca sola al abrirla, pero puedes revisar ahora si hay una versión nueva.</p>
      <Boton className="mt-3" icono={<RefreshCw aria-hidden="true" className={cx("size-4", buscando && "animate-spin")} />} disabled={buscando} onClick={() => void buscar()}>
        {buscando ? "Buscando…" : "Buscar actualizaciones"}
      </Boton>
    </Tarjeta>
  );
}

const NOMBRE_INICIO: Record<InicioAlAbrir, string> = { inicio: "Inicio", notas: "Notas", agenda: "Agenda" };

/** Pantalla con la que se abre la app cuando la URL no indica una. */
function AlAbrir() {
  const inicio = useUI((s) => s.inicioAlAbrir);
  const setInicio = useUI((s) => s.setInicioAlAbrir);
  return (
    <fieldset>
      <legend className="text-[15px] font-bold">Pantalla al abrir la app</legend>
      <p className="mt-0.5 text-[13px] text-fg-2">Elige con qué pantalla empieza la app cuando la abres desde su ícono o desde el navegador.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {INICIOS_AL_ABRIR.map((v) => (
          <label
            key={v}
            className={cx(
              "flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 text-[14px] font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent",
              inicio === v ? "bg-accent text-accent-fg" : "bg-surface-2 hover:bg-surface-3",
            )}
          >
            <input type="radio" name="inicio-al-abrir" className="sr-only" checked={inicio === v} onChange={() => setInicio(v)} />
            {NOMBRE_INICIO[v]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Apariencia() {
  const tema = useUI((s) => s.tema);
  const setTema = useUI((s) => s.setTema);
  const compacta = useUI((s) => s.lateralCompacta);
  const setCompacta = useUI((s) => s.setLateralCompacta);
  const opciones: { valor: Tema; texto: string; icono: React.ReactNode }[] = [
    { valor: "claro", texto: "Claro", icono: <Sun className="size-5" /> },
    { valor: "oscuro", texto: "Oscuro", icono: <Moon className="size-5" /> },
    { valor: "sistema", texto: "Según el sistema", icono: <Laptop className="size-5" /> },
  ];
  return (
    <Tarjeta className="space-y-6">
      <AlAbrir />
      <div className="border-t border-line pt-5">
      <fieldset>
        <legend className="text-[15px] font-bold">Tema</legend>
        <p className="mt-0.5 text-[13px] text-fg-2">«Según el sistema» cambia solo cuando tu dispositivo pasa a modo oscuro.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {opciones.map((o) => (
            <label
              key={o.valor}
              className={cx(
                "flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 text-[14px] font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent",
                tema === o.valor ? "bg-accent text-accent-fg" : "bg-surface-2 hover:bg-surface-3",
              )}
            >
              <input type="radio" name="tema" className="sr-only" checked={tema === o.valor} onChange={() => setTema(o.valor)} />
              {o.icono}
              {o.texto}
            </label>
          ))}
        </div>
      </fieldset>
      </div>
      <div className="hidden border-t border-line pt-5 lg:block">
        <p className="text-[15px] font-bold">Barra lateral</p>
        <p className="mt-0.5 mb-3 text-[13px] text-fg-2">Muestra solo los íconos para dejar más espacio al contenido.</p>
        <Interruptor checked={compacta} onChange={setCompacta} etiqueta="Barra lateral compacta" />
      </div>
    </Tarjeta>
  );
}

function SelectorMallaCard() {
  const mallaId = useApp((s) => s.mallaId);
  const malla = useApp((s) => s.malla);
  const cambiando = useApp((s) => s.cambiandoMalla);
  const cambiarMalla = useApp((s) => s.cambiarMalla);
  const actual = opcionMalla(mallaId);
  const totalCreditos = malla ? malla.ramos.reduce((s, r) => s + r.creditos, 0) : 0;

  return (
    <Tarjeta>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-2xl bg-ok-soft text-ok">
            <Layers className="size-4.5" />
          </span>
          <div>
            <h2 className="text-[15px] font-bold">Malla curricular activa</h2>
            <p className="mt-0.5 text-[13px] text-fg-2">
              Elige qué malla oficial de la EIT UDP quieres usar. Cada malla guarda su propio avance y notas por separado.
            </p>
          </div>
        </div>
        <Insignia tono="ok" icono={<CheckCircle2 className="size-3.5" />}>
          Activa: {actual.nombre}
        </Insignia>
      </div>

      {malla && (
        <p className="mt-3 rounded-2xl bg-surface-2 px-3.5 py-2 text-[12.5px] font-medium text-fg-2">
          {malla.carrera} · {malla.semestresObjetivo} semestres · {malla.ramos.length} ramos · {totalCreditos} créditos totales · máx. {malla.maxCreditosSemestre} cr/semestre
        </p>
      )}

      <div role="group" aria-label="Seleccionar malla curricular" className="mt-3 grid gap-2.5 sm:grid-cols-2">
        {MALLAS_DISPONIBLES.map((op) => {
          const activa = op.id === mallaId;
          return (
            <button
              key={op.id}
              type="button"
              disabled={cambiando}
              aria-pressed={activa}
              onClick={async () => {
                if (activa) return;
                const ok = await cambiarMalla(op.id);
                if (ok) toast(`Malla activa cambiada a ${op.nombre}`);
                else toast(`No se pudo cargar ${op.nombre}. Inténtalo de nuevo.`, "error");
              }}
              className={cx(
                "flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-colors disabled:opacity-60",
                activa
                  ? "border-ok/40 bg-ok-soft text-fg"
                  : "border-line bg-surface-2 text-fg hover:bg-surface-3",
              )}
            >
              <span
                aria-hidden="true"
                className={cx(
                  "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                  activa ? "border-ok bg-ok text-white dark:text-bg" : "border-line-strong bg-surface",
                )}
              >
                {activa && <Check className="size-3" />}
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-bold">{op.nombre}</span>
                <span className="mt-0.5 block text-[12px] text-fg-2">{op.descripcion}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Tarjeta>
  );
}

export function Configuracion() {
  const [pestana, setPestanaEstado] = useState<Pestana>(recordada);
  const setPestana = (p: Pestana) => {
    recordada = p;
    setPestanaEstado(p);
  };
  return (
    <div className="space-y-5">
      <Pestanas
        base="configuracion"
        etiqueta="Secciones de configuración"
        valor={pestana}
        onChange={setPestana}
        opciones={[
          { valor: "datos", etiqueta: "Datos académicos", icono: <IdCard /> },
          { valor: "respaldo", etiqueta: "Importar y respaldar", icono: <DatabaseBackup /> },
          { valor: "apariencia", etiqueta: "Apariencia", icono: <Palette /> },
        ]}
      />
      <PanelPestana base="configuracion" valor={pestana} className="max-w-3xl">
        {pestana === "datos" ? (
          <div className="space-y-4">
            <SelectorMallaCard />
            <TusDatos fijo />
          </div>
        ) : pestana === "respaldo" ? (
          <Tarjeta>
            <p className="mb-4 text-[13.5px] text-fg-2">Tus datos viven en este navegador. Respáldalos para no perderlos o para llevarlos a otro dispositivo. La sincronización con tu cuenta está en Mi cuenta.</p>
            <DatosDelDispositivo />
          </Tarjeta>
        ) : (
          <div className="space-y-4">
            <InstalarApp />
            <Actualizaciones />
            <Apariencia />
          </div>
        )}
      </PanelPestana>
    </div>
  );
}
