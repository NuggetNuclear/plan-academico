import {
  Check,
  CheckCircle2,
  DatabaseBackup,
  Download,
  IdCard,
  Laptop,
  Layers,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Share,
  ShieldCheck,
  SquarePlus,
  Sun,
} from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import {
  auditarContrasteTema,
  derivarTokensTema,
  esAparienciaDefecto,
  normalizarHex,
  PALETAS_RAMOS,
  PRESETS_ACENTO,
  PRESETS_SUPERFICIE,
  textoSobreFondo,
  type PaletaRamosId,
  type PresetSuperficieId,
  type RadioEstilo,
} from "../core/tema";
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

const NOMBRE_SUPERFICIE: Record<PresetSuperficieId, string> = {
  estandar: "Estándar",
  minimal: "Minimal",
  calido: "Papel cálido",
  amoled: "AMOLED",
  "alto-contraste": "Alto contraste AAA",
};

const NOMBRE_PALETA_RAMOS: Record<PaletaRamosId, string> = {
  daltonismo: "Estándar daltónico",
  pastel: "Pastel",
  vibrante: "Vibrante",
  monocromo: "Monocromo",
};

const OPCIONES_RADIO: { valor: RadioEstilo; nombre: string; detalle: string; muestra: string }[] = [
  { valor: "suave", nombre: "Suave", detalle: "Bordes amplios y orgánicos", muestra: "rounded-2xl" },
  { valor: "clasico", nombre: "Clásico", detalle: "Equilibrado y limpio", muestra: "rounded-lg" },
  { valor: "compacto", nombre: "Compacto", detalle: "Bordes precisos y densos", muestra: "rounded" },
];

const RE_HEX_VALIDO = /^#?[0-9a-f]{3}([0-9a-f]{3})?$/i;

function useEsOscuro(tema: Tema): boolean {
  const [sistemaOscuro, setSistemaOscuro] = useState(
    () => typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    if (typeof matchMedia === "undefined") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const actualizar = () => setSistemaOscuro(mq.matches);
    mq.addEventListener?.("change", actualizar);
    return () => mq.removeEventListener?.("change", actualizar);
  }, []);
  return tema === "oscuro" || (tema === "sistema" && sistemaOscuro);
}

function Apariencia() {
  const tema = useUI((s) => s.tema);
  const setTema = useUI((s) => s.setTema);
  const apariencia = useUI((s) => s.apariencia);
  const setApariencia = useUI((s) => s.setApariencia);
  const resetApariencia = useUI((s) => s.resetApariencia);
  const compacta = useUI((s) => s.lateralCompacta);
  const setCompacta = useUI((s) => s.setLateralCompacta);

  const oscuro = useEsOscuro(tema);
  const pickerId = useId();
  const hexId = useId();
  const hexAyudaId = useId();

  const [hexTexto, setHexTexto] = useState(apariencia.acentoCustom);
  const [hexAnterior, setHexAnterior] = useState(apariencia.acentoCustom);
  if (hexAnterior !== apariencia.acentoCustom) {
    setHexAnterior(apariencia.acentoCustom);
    setHexTexto(apariencia.acentoCustom);
  }

  const auditoria = useMemo(() => auditarContrasteTema(apariencia, oscuro), [apariencia, oscuro]);
  const tokensActivos = useMemo(() => derivarTokensTema(apariencia, oscuro), [apariencia, oscuro]);
  const esDefecto = esAparienciaDefecto(apariencia) && tema === "sistema";

  const parAcentoTarjeta = auditoria.pares.find((p) => p.id === "accent-surface");
  const parBotonAcento = auditoria.pares.find((p) => p.id === "accent-fg");
  const parTextoFondo = auditoria.pares.find((p) => p.id === "fg-bg");

  const hexInvalido = hexTexto.trim().length > 0 && !RE_HEX_VALIDO.test(hexTexto.trim());
  const colorAjustado =
    apariencia.acento === "personalizado" &&
    tokensActivos["--accent"].toLowerCase() !== normalizarHex(apariencia.acentoCustom).toLowerCase();

  const opcionesModo: { valor: Tema; texto: string; detalle: string; icono: React.ReactNode }[] = [
    { valor: "claro", texto: "Claro", detalle: "Fondo luminoso de día", icono: <Sun aria-hidden="true" className="size-5" /> },
    { valor: "oscuro", texto: "Oscuro", detalle: "Descansa la vista de noche", icono: <Moon aria-hidden="true" className="size-5" /> },
    { valor: "sistema", texto: "Según el sistema", detalle: "Sigue a tu dispositivo", icono: <Laptop aria-hidden="true" className="size-5" /> },
  ];

  const onCambioHex = (valor: string) => {
    setHexTexto(valor);
    if (RE_HEX_VALIDO.test(valor.trim())) {
      setApariencia({ acento: "personalizado", acentoCustom: normalizarHex(valor) });
    }
  };

  const onBlurHex = () => {
    if (!RE_HEX_VALIDO.test(hexTexto.trim())) {
      setHexTexto(apariencia.acentoCustom);
    } else {
      const normalizado = normalizarHex(hexTexto);
      setHexTexto(normalizado);
      setApariencia({ acento: "personalizado", acentoCustom: normalizado });
    }
  };

  const onRestablecer = () => {
    resetApariencia();
    setTema("sistema");
    toast("Apariencia restablecida a los valores por defecto.");
  };

  return (
    <>
      <Tarjeta className="space-y-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent">
              <Palette aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="break-words text-[16px] font-bold tracking-tight">Apariencia y colores</h2>
              <p className="mt-0.5 text-[13px] text-fg-2">
                Personaliza el modo, la superficie, el color de acento y la paleta de tus ramos con contraste WCAG verificado en tiempo real.
              </p>
            </div>
          </div>
          <Boton
            tamano="sm"
            variante="secundario"
            icono={<RotateCcw aria-hidden="true" className="size-3.5" />}
            disabled={esDefecto}
            onClick={onRestablecer}
          >
            Restablecer apariencia
          </Boton>
        </div>

        {/* 1. Modo de color */}
        <section aria-labelledby="apariencia-modo" className="space-y-2.5 border-t border-line pt-5">
          <div>
            <h3 id="apariencia-modo" className="text-[14.5px] font-bold">Modo de color</h3>
            <p className="mt-0.5 text-[12.5px] text-fg-2">«Según el sistema» cambia automáticamente cuando tu dispositivo pasa a modo oscuro.</p>
          </div>
          <div role="group" aria-labelledby="apariencia-modo" className="grid gap-2.5 sm:grid-cols-3">
            {opcionesModo.map((o) => {
              const activo = tema === o.valor;
              return (
                <button
                  key={o.valor}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => setTema(o.valor)}
                  className={cx(
                    "flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors",
                    activo
                      ? "border-accent bg-accent text-accent-fg shadow-soft"
                      : "border-line bg-surface-2 text-fg hover:bg-surface-3",
                  )}
                >
                  {o.icono}
                  <span className="min-w-0">
                    <span className="block text-[14px] font-bold leading-tight">{o.texto}</span>
                    <span className={cx("mt-0.5 block text-[11.5px]", activo ? "opacity-90" : "text-fg-2")}>{o.detalle}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Estilo de superficie */}
        <section aria-labelledby="apariencia-superficie" className="space-y-2.5 border-t border-line pt-5">
          <div>
            <h3 id="apariencia-superficie" className="text-[14.5px] font-bold">Superficie y atmósfera</h3>
            <p className="mt-0.5 text-[12.5px] text-fg-2">Elige la base visual de fondos y tarjetas. Alto contraste garantiza WCAG AAA (≥ 7:1).</p>
          </div>
          <div role="group" aria-labelledby="apariencia-superficie" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {PRESETS_SUPERFICIE.map((preset) => {
              const activa = apariencia.superficie === preset.id;
              const vistaTokens = oscuro ? preset.oscuro : preset.claro;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={activa}
                  onClick={() => setApariencia({ superficie: preset.id })}
                  className={cx(
                    "flex flex-col gap-2.5 rounded-2xl border p-3 text-left transition-colors",
                    activa
                      ? "border-accent bg-accent-soft/70 ring-1 ring-accent"
                      : "border-line bg-surface-2 hover:bg-surface-3",
                  )}
                >
                  {/* Mini visual swatch preview */}
                  <div
                    aria-hidden="true"
                    style={{ backgroundColor: vistaTokens.bg, borderColor: vistaTokens.line }}
                    className="flex items-center gap-2 rounded-xl border p-2"
                  >
                    <div
                      style={{ backgroundColor: vistaTokens.surface, borderColor: vistaTokens.line }}
                      className="flex flex-1 flex-col gap-1.5 rounded-lg border p-2"
                    >
                      <span style={{ backgroundColor: vistaTokens.fg }} className="block h-1.5 w-3/4 rounded-full" />
                      <span style={{ backgroundColor: vistaTokens.fg2 }} className="block h-1.5 w-1/2 rounded-full opacity-80" />
                    </div>
                    <div className="flex flex-col items-center gap-1.5">
                      <span style={{ backgroundColor: tokensActivos["--accent"] }} className="block size-3.5 rounded-full" />
                      <span style={{ backgroundColor: vistaTokens.ok }} className="block size-2.5 rounded-full" />
                    </div>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block text-[13.5px] font-bold text-fg">{NOMBRE_SUPERFICIE[preset.id]}</span>
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-fg-2">{preset.descripcion}</span>
                    </div>
                    <span
                      aria-hidden="true"
                      className={cx(
                        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                        activa ? "border-accent bg-accent text-accent-fg" : "border-line-strong bg-surface",
                      )}
                    >
                      {activa && <Check className="size-3 stroke-[3]" />}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Color de acento personalizado + Live WCAG contrast + Preview */}
        <section aria-labelledby="apariencia-acento" className="space-y-3.5 border-t border-line pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 id="apariencia-acento" className="text-[14.5px] font-bold">Color de acento personalizado</h3>
              <p className="mt-0.5 text-[12.5px] text-fg-2">
                Elige un preset o cualquier color hexadecimal. Ajustamos automáticamente la legibilidad para cumplir WCAG.
              </p>
            </div>
            <div
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 rounded-full border border-ok/30 bg-ok-soft px-3 py-1 text-[12px] font-bold text-ok"
            >
              <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
              <span>
                {auditoria.nivelGlobal} {auditoria.minimo.toFixed(1)}:1 ✓
              </span>
            </div>
          </div>

          {/* Curated swatches */}
          <div role="group" aria-label="Colores de acento predefinidos" className="flex flex-wrap items-center gap-2.5">
            {PRESETS_ACENTO.map((preset) => {
              const color = oscuro ? preset.oscuro : preset.claro;
              const activo = apariencia.acento === preset.id;
              const fgCheck = textoSobreFondo(color);
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-label={`Color de acento ${preset.nombre}`}
                  aria-pressed={activo}
                  title={preset.nombre}
                  onClick={() => setApariencia({ acento: preset.id })}
                  className={cx(
                    "inline-flex min-h-10 items-center gap-2 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold transition-colors",
                    activo
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-line bg-surface-2 text-fg hover:bg-surface-3",
                  )}
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: color, color: fgCheck }}
                    className="grid size-6 shrink-0 place-items-center rounded-full shadow-xs"
                  >
                    {activo && <Check className="size-3.5 stroke-[3]" />}
                  </span>
                  <span>{preset.nombre}</span>
                </button>
              );
            })}
          </div>

          {/* Native color picker + editable #RRGGBB hex input */}
          <div className="grid gap-3 rounded-2xl border border-line bg-surface-2 p-3.5 sm:grid-cols-2">
            <div className="flex items-center gap-3">
              <div className="relative shrink-0">
                <input
                  id={pickerId}
                  type="color"
                  value={normalizarHex(apariencia.acentoCustom)}
                  onChange={(e) => {
                    const hex = normalizarHex(e.target.value);
                    setHexTexto(hex);
                    setApariencia({ acento: "personalizado", acentoCustom: hex });
                  }}
                  className="size-11 cursor-pointer rounded-xl border border-line-strong bg-surface p-1"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor={pickerId} className="block text-[13px] font-bold text-fg">
                  Selector libre de color
                </label>
                <p className="text-[11.5px] text-fg-2">
                  {apariencia.acento === "personalizado"
                    ? `Activo: ${normalizarHex(apariencia.acentoCustom).toUpperCase()}`
                    : "Toca para elegir cualquier tono"}
                </p>
              </div>
            </div>

            <div>
              <label htmlFor={hexId} className="block text-[12.5px] font-bold text-fg">
                Código hexadecimal (#RRGGBB)
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  id={hexId}
                  type="text"
                  inputMode="text"
                  spellCheck={false}
                  maxLength={7}
                  value={hexTexto}
                  aria-invalid={hexInvalido}
                  aria-describedby={hexAyudaId}
                  placeholder="#5b47f0"
                  onChange={(e) => onCambioHex(e.target.value)}
                  onBlur={onBlurHex}
                  className={cx("input py-1.5 font-mono text-[13px] uppercase", hexInvalido && "border-danger")}
                />
              </div>
              <p id={hexAyudaId} className={cx("mt-1 text-[11.5px]", hexInvalido ? "font-semibold text-danger" : "text-fg-2")}>
                {hexInvalido
                  ? "Ingresa un color válido de 3 o 6 dígitos (ej. #5b47f0)."
                  : colorAjustado
                    ? `Ajustado a ${tokensActivos["--accent"].toUpperCase()} para mantener contraste legible.`
                    : "Acepta formatos #RGB o #RRGGBB."}
              </p>
            </div>
          </div>

          {/* Live preview strip + key WCAG ratios */}
          <div className="rounded-2xl border border-line bg-bg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11.5px] font-bold tracking-wide text-fg-2 uppercase">Vista previa en vivo</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-semibold text-fg-2">
                {parTextoFondo && <span>Texto {parTextoFondo.ratio.toFixed(1)}:1</span>}
                {parAcentoTarjeta && <span>Acento {parAcentoTarjeta.ratio.toFixed(1)}:1</span>}
                {parBotonAcento && <span>Botón {parBotonAcento.ratio.toFixed(1)}:1</span>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-3.5">
              <span className="inline-flex min-h-9 items-center justify-center rounded-full bg-accent px-4 py-1.5 text-[13px] font-semibold text-accent-fg shadow-soft">
                Guardar cambios
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-accent-line bg-accent-soft px-2.5 py-1 text-[12px] font-semibold text-accent">
                Semestre activo
              </span>
              <span className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-[12px] font-semibold text-fg">
                <span aria-hidden="true" style={{ backgroundColor: tokensActivos["--s1"] }} className="h-4 w-1.5 rounded-full" />
                <span>CIT-2100 · Lun 08:30</span>
              </span>
            </div>
          </div>
        </section>

        {/* 4. Paleta de colores para ramos */}
        <section aria-labelledby="apariencia-paleta" className="space-y-2.5 border-t border-line pt-5">
          <div>
            <h3 id="apariencia-paleta" className="text-[14.5px] font-bold">Paleta de colores para ramos (Malla y Horarios)</h3>
            <p className="mt-0.5 text-[12.5px] text-fg-2">Colores categóricos usados para diferenciar ramos en tu horario y áreas en tu malla.</p>
          </div>
          <div role="group" aria-labelledby="apariencia-paleta" className="grid gap-2.5 sm:grid-cols-2">
            {PALETAS_RAMOS.map((paleta) => {
              const activa = apariencia.paletaRamos === paleta.id;
              const colores = oscuro ? paleta.oscuro : paleta.claro;
              return (
                <button
                  key={paleta.id}
                  type="button"
                  aria-pressed={activa}
                  onClick={() => setApariencia({ paletaRamos: paleta.id })}
                  className={cx(
                    "flex flex-col gap-2.5 rounded-2xl border p-3.5 text-left transition-colors",
                    activa
                      ? "border-accent bg-accent-soft/70 ring-1 ring-accent"
                      : "border-line bg-surface-2 hover:bg-surface-3",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block text-[13.5px] font-bold text-fg">{NOMBRE_PALETA_RAMOS[paleta.id]}</span>
                      <span className="mt-0.5 block text-[11.5px] text-fg-2">{paleta.descripcion}</span>
                    </div>
                    <span
                      aria-hidden="true"
                      className={cx(
                        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                        activa ? "border-accent bg-accent text-accent-fg" : "border-line-strong bg-surface",
                      )}
                    >
                      {activa && <Check className="size-3 stroke-[3]" />}
                    </span>
                  </div>
                  <div aria-hidden="true" className="grid grid-cols-8 gap-1.5">
                    {colores.map((c, idx) => (
                      <span
                        key={idx}
                        style={{ backgroundColor: c }}
                        className="h-5 rounded-md border border-black/10 dark:border-white/10"
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 5. Estilo de esquinas */}
        <section aria-labelledby="apariencia-radio" className="space-y-2.5 border-t border-line pt-5">
          <div>
            <h3 id="apariencia-radio" className="text-[14.5px] font-bold">Estilo de esquinas</h3>
            <p className="mt-0.5 text-[12.5px] text-fg-2">Ajusta el redondeado de tarjetas, campos y controles.</p>
          </div>
          <div role="group" aria-labelledby="apariencia-radio" className="grid grid-cols-3 gap-2 sm:gap-2.5">
            {OPCIONES_RADIO.map((op) => {
              const activo = apariencia.radio === op.valor;
              return (
                <button
                  key={op.valor}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => setApariencia({ radio: op.valor })}
                  className={cx(
                    "flex flex-col items-start gap-2 rounded-2xl border p-2.5 text-left transition-colors sm:p-3",
                    activo
                      ? "border-accent bg-accent-soft/70 ring-1 ring-accent"
                      : "border-line bg-surface-2 hover:bg-surface-3",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cx(
                      "block size-7 border-2",
                      op.muestra,
                      activo ? "border-accent bg-accent-soft" : "border-fg-3 bg-surface",
                    )}
                  />
                  <div>
                    <span className="block text-[13.5px] font-bold text-fg">{op.nombre}</span>
                    <span className="mt-0.5 hidden text-[11.5px] text-fg-2 sm:block">{op.detalle}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </Tarjeta>

      <Tarjeta className="space-y-6">
        <AlAbrir />
        <div className="hidden border-t border-line pt-5 lg:block">
          <h2 className="text-[15px] font-bold">Barra lateral</h2>
          <p className="mt-0.5 mb-3 text-[13px] text-fg-2">Muestra solo los íconos para dejar más espacio al contenido.</p>
          <Interruptor checked={compacta} onChange={setCompacta} etiqueta="Barra lateral compacta" />
        </div>
      </Tarjeta>
    </>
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
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-2xl bg-ok-soft text-ok">
            <Layers className="size-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-[15px] font-bold">Malla curricular activa</h2>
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
  const foco = useUI((s) => s.foco);
  const limpiarFoco = useUI((s) => s.limpiarFoco);
  const [pestana, setPestanaEstado] = useState<Pestana>(() => {
    if (foco?.vista === "configuracion" && foco.id === "apariencia") {
      recordada = "apariencia";
      return "apariencia";
    }
    return recordada;
  });
  const setPestana = (p: Pestana) => {
    recordada = p;
    setPestanaEstado(p);
  };
  useEffect(() => {
    if (foco?.vista === "configuracion" && foco.id === "apariencia") {
      recordada = "apariencia";
      setPestanaEstado("apariencia");
      limpiarFoco();
    }
  }, [foco, limpiarFoco]);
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
            <Apariencia />
            <InstalarApp />
            <Actualizaciones />
          </div>
        )}
      </PanelPestana>
    </div>
  );
}
