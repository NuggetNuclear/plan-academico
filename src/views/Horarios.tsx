import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Filter,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { aprobadosSet } from "../core/academic";
import { analizarRamoEnMalla, codigosRecomendadosDelPlan } from "../core/horarios/malla";
import {
  aplicarPresetGod,
  bloquesDePresets,
  bloquesEfectivosBloqueados,
  calcularMetricas,
  filtrarSeccionesRamo,
  filtrosPorDefecto,
  generarHorarios,
} from "../core/horarios/motor";
import { leerArchivoOferta } from "../core/horarios/parser";
import {
  BLOQUES_UDP,
  type CriterioOrden,
  type FiltrosGenerador,
  type HorarioFavorito,
  type OfertaAcademica,
  type PresetGod,
  type SeccionOferta,
} from "../core/horarios/types";
import { MALLAS_DISPONIBLES, opcionMalla, useApp, useCtx } from "../store/app";
import { agregarRamoAPeriodo, obtenerPeriodo } from "../store/mutaciones";
import { escribirLocal, leerLocal, pedirTexto, toast, useUI } from "../store/ui";
import { Popover } from "../ui/overlays";
import { Aviso, Boton, Insignia, Interruptor, Segmentado, Vacio, cx } from "../ui/primitives";
import { GrillaHorario } from "./horarios/GrillaHorario";
import { PanelResumen } from "./horarios/PanelResumen";
import { SelectorRamos } from "./horarios/SelectorRamos";

const KEY_ESTADO = "notas.v1.horarios.estado";
const KEY_FAVS = "notas.v1.horarios.favs";
const KEY_CUSTOM = "notas.v1.horarios.ofertaCustom";

const PRESETS_GOD_UI: { id: PresetGod; etiqueta: string; descripcion: string }[] = [
  { id: "optimoGod", etiqueta: "✨ Óptimo GOD", descripcion: "Maximiza puntaje GOD (0 ventanas, 3–4 días, viernes libre)" },
  { id: "menosDias", etiqueta: "🔥 Menos días", descripcion: "Compacta en la menor cantidad de días en campus" },
  { id: "viernesLibre", etiqueta: "🏖️ Viernes libre", descripcion: "Bloquea todos los bloques del viernes" },
  { id: "sinBloqueA", etiqueta: "😴 Sin bloque A", descripcion: "Evita clases a las 08:30 AM" },
  { id: "soloManana", etiqueta: "🌅 Solo mañana", descripcion: "Solo bloques A–D (08:30 a 14:20)" },
];

/** Topes de créditos oficiales UDP/EIT (Art. 16 Regl. Pregrado UDP: 36 cr regular, hasta 42 cr sobrecarga). */
export const CREDITOS_REGULAR_EIT = 36;
export const CREDITOS_SOBRECARGA_EIT = 42;

interface EstadoGuardado {
  seleccionados: string[];
  filtros: FiltrosGenerador;
  modo: "auto" | "manual";
  seleccionManual: Record<string, string>;
  modoCondicional?: boolean;
}

function cargarEstadoInicial(): EstadoGuardado {
  const def: EstadoGuardado = {
    seleccionados: [],
    filtros: filtrosPorDefecto(),
    modo: "auto",
    seleccionManual: {},
    modoCondicional: false,
  };
  const raw = leerLocal(KEY_ESTADO);
  if (!raw) return def;
  try {
    const p = JSON.parse(raw) as Partial<EstadoGuardado>;
    return {
      seleccionados: Array.isArray(p.seleccionados) ? p.seleccionados : [],
      filtros: { ...filtrosPorDefecto(), ...(p.filtros ?? {}) },
      modo: p.modo === "manual" ? "manual" : "auto",
      seleccionManual: p.seleccionManual && typeof p.seleccionManual === "object" ? p.seleccionManual : {},
      modoCondicional: Boolean(p.modoCondicional),
    };
  } catch {
    return def;
  }
}

function cargarFavoritos(): HorarioFavorito[] {
  const raw = leerLocal(KEY_FAVS);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function cargarOfertaCustom(): OfertaAcademica | null {
  const raw = leerLocal(KEY_CUSTOM);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as OfertaAcademica;
    return parsed && Array.isArray(parsed.ramos) ? parsed : null;
  } catch {
    return null;
  }
}

export function Horarios() {
  const ctx = useCtx();
  const mutar = useApp((s) => s.mutar);
  const mallaId = useApp((s) => s.mallaId);
  const cambiandoMalla = useApp((s) => s.cambiandoMalla);
  const cambiarMalla = useApp((s) => s.cambiarMalla);
  const irA = useUI((s) => s.irA);
  const mallaActual = opcionMalla(mallaId);
  const otraMalla = MALLAS_DISPONIBLES.find((m) => m.id !== mallaId) ?? MALLAS_DISPONIBLES[0];

  const [ofertaBase, setOfertaBase] = useState<OfertaAcademica | null>(null);
  const [ofertaCustom, setOfertaCustom] = useState<OfertaAcademica | null>(() => cargarOfertaCustom());
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const inicial = useMemo(() => cargarEstadoInicial(), []);
  const [seleccionados, setSeleccionados] = useState<string[]>(inicial.seleccionados);
  const [filtros, setFiltros] = useState<FiltrosGenerador>(inicial.filtros);
  const [modo, setModo] = useState<"auto" | "manual">(inicial.modo);
  const [modoCondicional, setModoCondicional] = useState<boolean>(Boolean(inicial.modoCondicional));
  const [seleccionManual, setSeleccionManual] = useState<Record<string, string>>(inicial.seleccionManual);
  const [indiceAuto, setIndiceAuto] = useState(0);
  const [favoritos, setFavoritos] = useState<HorarioFavorito[]>(() => cargarFavoritos());
  const [previewSeccion, setPreviewSeccion] = useState<SeccionOferta | null>(null);
  const [ramoExpandido, setRamoExpandido] = useState<string | null>(null);
  const [pestanaMovil, setPestanaMovil] = useState<"ramos" | "horario" | "paquetes">("ramos");
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);

  const btnFiltrosRef = useRef<HTMLButtonElement>(null);
  const inputArchivoRef = useRef<HTMLInputElement>(null);

  // Cargar oferta precargada 2026-1
  useEffect(() => {
    let cancelado = false;
    const url = `${import.meta.env.BASE_URL}oferta/eit.json`;
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<OfertaAcademica>;
      })
      .then((data) => {
        if (!cancelado) {
          setOfertaBase(data);
          setErrorCarga(null);
        }
      })
      .catch(() => {
        if (!cancelado) {
          setErrorCarga("No se pudo cargar la oferta académica precargada. Puedes subir un archivo Excel.");
        }
      });
    return () => {
      cancelado = true;
    };
  }, []);

  const oferta = ofertaCustom ?? ofertaBase;

  // Persistir estado de selección y filtros
  useEffect(() => {
    escribirLocal(
      KEY_ESTADO,
      JSON.stringify({ seleccionados, filtros, modo, seleccionManual, modoCondicional }),
    );
  }, [seleccionados, filtros, modo, seleccionManual, modoCondicional]);

  useEffect(() => {
    escribirLocal(KEY_FAVS, JSON.stringify(favoritos));
  }, [favoritos]);

  const aprobados = useMemo(() => aprobadosSet(ctx), [ctx]);

  const infoPorCodigo = useMemo(() => {
    const m = new Map<string, ReturnType<typeof analizarRamoEnMalla>>();
    if (!oferta) return m;
    for (const r of oferta.ramos) {
      m.set(r.codigo, analizarRamoEnMalla(ctx, r, aprobados));
    }
    return m;
  }, [ctx, oferta, aprobados]);

  const ramosPorCodigo = useMemo(
    () => new Map((oferta?.ramos ?? []).map((r) => [r.codigo, r])),
    [oferta],
  );

  // Filtrar seleccionados que existan en la oferta actual
  const seleccionadosValidos = useMemo(
    () => seleccionados.filter((c) => ramosPorCodigo.has(c)),
    [seleccionados, ramosPorCodigo],
  );

  const ramosSeleccionados = useMemo(
    () => seleccionadosValidos.map((c) => ramosPorCodigo.get(c)!),
    [seleccionadosValidos, ramosPorCodigo],
  );

  // Generación automática sin topes
  const resultadoAuto = useMemo(() => {
    if (modo !== "auto" || !ramosSeleccionados.length) {
      return { horarios: [], totalEncontrados: 0, truncado: false };
    }
    return generarHorarios(ramosSeleccionados, filtros, 300);
  }, [modo, ramosSeleccionados, filtros]);

  const indiceSeguro =
    resultadoAuto.horarios.length > 0
      ? Math.min(indiceAuto, resultadoAuto.horarios.length - 1)
      : 0;

  // Resetear índice cuando cambian los ramos o filtros
  useEffect(() => {
    setIndiceAuto(0);
  }, [seleccionadosValidos.join(","), filtros]);

  // Secciones activas en modo manual
  const seccionesManuales = useMemo(() => {
    const res: SeccionOferta[] = [];
    for (const r of ramosSeleccionados) {
      const elegibles = filtrarSeccionesRamo(r, {
        ...filtros,
        seccionesFijas: {},
        paquetesExcluidos: [],
      });
      const paq = seleccionManual[r.codigo];
      const encontrada = elegibles.find((s) => s.paquete === paq);
      if (encontrada) res.push(encontrada);
    }
    return res;
  }, [ramosSeleccionados, filtros, seleccionManual]);

  const seccionesActivas: SeccionOferta[] =
    modo === "auto"
      ? (resultadoAuto.horarios[indiceSeguro]?.secciones ?? [])
      : seccionesManuales;

  const metricasActivas = useMemo(
    () =>
      modo === "auto" && resultadoAuto.horarios[indiceSeguro]
        ? resultadoAuto.horarios[indiceSeguro].metricas
        : calcularMetricas(seccionesActivas, filtros.ignorarAyudantiaOpcional),
    [modo, resultadoAuto, indiceSeguro, seccionesActivas, filtros.ignorarAyudantiaOpcional],
  );

  // Atajos de teclado ← / → para navegar combinaciones en PC
  useEffect(() => {
    if (modo !== "auto" || resultadoAuto.horarios.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") {
        setIndiceAuto((i) => (i > 0 ? i - 1 : resultadoAuto.horarios.length - 1));
      } else if (e.key === "ArrowRight") {
        setIndiceAuto((i) => (i + 1) % resultadoAuto.horarios.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modo, resultadoAuto.horarios.length]);

  const sedesDisponibles = useMemo(() => {
    const s = new Set<string>();
    oferta?.ramos.forEach((r) => r.secciones.forEach((sec) => s.add(sec.sede)));
    return [...s].sort();
  }, [oferta]);

  // ── Handlers ──
  const toggleRamo = (codigo: string) => {
    setSeleccionados((prev) => {
      const existe = prev.includes(codigo);
      if (existe) {
        setFiltros((f) => {
          const nf = { ...f.seccionesFijas };
          delete nf[codigo];
          return { ...f, seccionesFijas: nf };
        });
        return prev.filter((c) => c !== codigo);
      }
      return [...prev, codigo];
    });
  };

  const cargarRecomendados = () => {
    if (!oferta) return;
    const rec = codigosRecomendadosDelPlan(ctx, oferta);
    if (!rec.length) {
      toast("No encontré ramos del próximo semestre en esta oferta.", "info");
      return;
    }
    setSeleccionados(rec);
    toast(`Cargados ${rec.length} ramos de tu próximo semestre`);
    setPestanaMovil("horario");
  };

  const bloquesEfectivos = useMemo(() => bloquesEfectivosBloqueados(filtros), [filtros]);
  const bloquesPresetSet = useMemo(() => new Set(bloquesDePresets(filtros.presets)), [filtros.presets]);

  const toggleBloqueo = (clave: string) => {
    if (bloquesPresetSet.has(clave) && !filtros.bloquesBloqueados.includes(clave)) {
      toast("Bloque restringido por un preset GOD activo. Desactiva el chip para liberarlo.", "info");
      return;
    }
    setFiltros((f) => {
      const set = new Set(f.bloquesBloqueados);
      if (set.has(clave)) set.delete(clave);
      else set.add(clave);
      return { ...f, bloquesBloqueados: [...set] };
    });
  };

  const togglePresetGod = (preset: PresetGod) => {
    setFiltros((f) => aplicarPresetGod(f, preset));
  };

  const presetActivo = (preset: PresetGod): boolean => {
    if (preset === "optimoGod") return filtros.orden === "god";
    if (preset === "menosDias") return filtros.orden === "dias";
    return Boolean(filtros.presets?.includes(preset));
  };

  const tienePresetsHorarios = Boolean(
    filtros.presets?.some((p) => p === "viernesLibre" || p === "sinBloqueA" || p === "soloManana"),
  );

  const fijarSeccion = (codigo: string, paquete: string | null) => {
    setFiltros((f) => {
      const nf = { ...f.seccionesFijas };
      if (paquete) nf[codigo] = paquete;
      else delete nf[codigo];
      return { ...f, seccionesFijas: nf };
    });
  };

  const toggleExcluirPaquete = (paquete: string) => {
    setFiltros((f) => {
      const set = new Set(f.paquetesExcluidos);
      if (set.has(paquete)) set.delete(paquete);
      else set.add(paquete);
      return { ...f, paquetesExcluidos: [...set] };
    });
  };

  const elegirSeccionManual = (codigo: string, paquete: string) => {
    setSeleccionManual((prev) => ({ ...prev, [codigo]: paquete }));
  };

  const idActual = seccionesActivas.map((s) => s.paquete).sort().join("|");
  const esFavoritoActual = Boolean(idActual) && favoritos.some((f) => f.id === idActual);

  const toggleFavorito = async () => {
    if (!seccionesActivas.length) return;
    if (esFavoritoActual) {
      setFavoritos((prev) => prev.filter((f) => f.id !== idActual));
      toast("Quitado de favoritos", "info");
      return;
    }
    const nombre = await pedirTexto({
      titulo: "Guardar horario favorito",
      mensaje: "Dale un nombre corto para reconocer esta combinación después.",
      aceptar: "Guardar",
      campo: {
        etiqueta: "Nombre",
        valor: `Opción ${favoritos.length + 1} (${metricasActivas.ventanas} vent., ${metricasActivas.diasConClases} días)`,
        placeholder: "Ej. Sin viernes / Mañanas libres",
      },
    });
    if (!nombre) return;
    setFavoritos((prev) => [
      {
        id: idActual,
        nombre: nombre.trim(),
        fecha: new Date().toISOString().slice(0, 10),
        paquetes: seccionesActivas.map((s) => s.paquete),
      },
      ...prev,
    ]);
    toast("Horario guardado en favoritos");
  };

  const cargarFavorito = (fav: HorarioFavorito) => {
    if (!oferta) return;
    const paqSet = new Set(fav.paquetes);
    const codigos: string[] = [];
    const manual: Record<string, string> = {};
    for (const r of oferta.ramos) {
      const sec = r.secciones.find((s) => paqSet.has(s.paquete));
      if (sec) {
        codigos.push(r.codigo);
        manual[r.codigo] = sec.paquete;
      }
    }
    if (!codigos.length) {
      toast("Los paquetes de este favorito no están en la oferta cargada.", "error");
      return;
    }
    setSeleccionados(codigos);
    setSeleccionManual(manual);
    setModo("manual");
    setPestanaMovil("horario");
    toast(`Cargado: ${fav.nombre}`);
  };

  const llevarANotas = () => {
    if (!seccionesActivas.length) return;
    let agregados = 0;
    let omitidos = 0;
    mutar("Llevar horario a Notas", (c) => {
      const p = obtenerPeriodo(c.st, "regular", c.st.semestreActual, true)!;
      const yaUsados = new Set(p.ramos.map((e) => e.id));
      for (const sec of seccionesActivas) {
        const info = infoPorCodigo.get(sec.codigo);
        let targetId = info?.mallaId;
        // Si es electivo y la primera casilla ya se usó, buscar otra libre
        if (info?.esElectivo && targetId && yaUsados.has(targetId)) {
          const libre = c.cur.ramos.find(
            (r) =>
              (info.areaElectivo === "Informática"
                ? r.id.startsWith("ELEC-INF") || r.id.startsWith("CIT-37")
                : r.id.startsWith("ELEC-TEL") || r.id.startsWith("CIT-38")) &&
              !yaUsados.has(r.id) &&
              !aprobados.has(r.id),
          );
          if (libre) targetId = libre.id;
        }
        if (targetId && c.cur.map[targetId]) {
          const entrada = agregarRamoAPeriodo(c, p, targetId);
          if (info?.esElectivo || info?.esTitulacion) {
            entrada.siglaReal = sec.codigo;
            entrada.nombreReal = sec.nombre;
          }
          yaUsados.add(targetId);
          agregados++;
        } else {
          omitidos++;
        }
      }
    });
    if (agregados > 0) {
      toast(
        `${agregados} ${agregados === 1 ? "ramo agregado" : "ramos agregados"} al Semestre ${ctx.st.semestreActual}${omitidos ? ` (${omitidos} fuera de malla)` : ""}`,
        "ok",
        { etiqueta: "Ir a Notas", fn: () => irA("notas") },
      );
    } else {
      toast("Ninguno de estos ramos coincide con una casilla de tu malla actual.", "info");
    }
  };

  const subirExcel = async (file: File | undefined) => {
    if (!file) return;
    try {
      const nueva = await leerArchivoOferta(file);
      setOfertaCustom(nueva);
      escribirLocal(KEY_CUSTOM, JSON.stringify(nueva));
      toast(`Oferta cargada: ${nueva.ramos.length} ramos desde ${file.name}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudo leer el archivo Excel", "error");
    }
  };

  const restaurarOfertaBase = () => {
    setOfertaCustom(null);
    escribirLocal(KEY_CUSTOM, null);
    toast("Volviste a la oferta precargada 2026-1", "info");
  };

  const filtrosActivosCount =
    (filtros.sedes.length === 1 && filtros.sedes[0] === "S-SANTIAGO" ? 0 : 1) +
    (!filtros.soloVacantesCarrera ? 1 : 0) +
    (filtros.soloConVacantes ? 1 : 0) +
    (filtros.ignorarAyudantiaOpcional ? 1 : 0) +
    filtros.bloquesBloqueados.length;

  const rangoHorarioTexto =
    metricasActivas.ultimoBloque >= 0 && metricasActivas.primerBloque < BLOQUES_UDP.length
      ? `${BLOQUES_UDP[metricasActivas.primerBloque].inicio}–${BLOQUES_UDP[metricasActivas.ultimoBloque].fin}`
      : null;

  if (!oferta && !errorCarga) {
    return (
      <div className="py-16 text-center text-[14px] text-fg-2" role="status">
        Cargando oferta académica 2026-1…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ── Cabecera contextual: periodo, malla activa, oferta cargada y subir Excel ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Insignia tono="acento" icono={<CalendarClock className="size-3.5" />}>
            Oferta {oferta?.periodo ?? "—"}
          </Insignia>
          <Insignia tono="ok" icono={<CheckCircle2 className="size-3.5" />}>
            Evaluando con: {mallaActual.nombreCorto}
          </Insignia>
          <Boton
            variante="fantasma"
            tamano="sm"
            disabled={cambiandoMalla}
            icono={<ArrowLeftRight className="size-3.5" />}
            onClick={async () => {
              const ok = await cambiarMalla(otraMalla.id);
              if (ok) toast(`Evaluando horarios con ${otraMalla.nombre}`);
              else toast(`No se pudo cargar ${otraMalla.nombre}.`, "error");
            }}
          >
            Cambiar a {otraMalla.nombreCorto}
          </Boton>
          {oferta && (
            <span className="text-[12.5px] font-medium text-fg-2">
              {oferta.ramos.length} asignaturas · {oferta.fuente}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputArchivoRef}
            type="file"
            accept=".xls,.xlsx,.xml"
            aria-label="Subir archivo Excel de oferta académica"
            className="hidden"
            onChange={(e) => {
              void subirExcel(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {ofertaCustom && (
            <Boton
              variante="fantasma"
              tamano="sm"
              icono={<RotateCcw className="size-3.5" />}
              onClick={restaurarOfertaBase}
            >
              Volver a 2026-1
            </Boton>
          )}
          <Boton
            variante="secundario"
            tamano="sm"
            icono={<Upload className="size-3.5" />}
            onClick={() => inputArchivoRef.current?.click()}
          >
            Subir Excel
          </Boton>
        </div>
      </div>

      {errorCarga && !oferta && (
        <Aviso tono="danger" icono={<AlertTriangle className="size-4" />}>
          {errorCarga}
        </Aviso>
      )}

      {/* ── Switcher móvil sticky (Ramos / Horario / Paquetes) ── */}
      {oferta && (
        <div className="sticky top-[62px] z-20 -mx-1 bg-bg/90 px-1 py-1.5 backdrop-blur-md lg:hidden">
          <div role="group" aria-label="Secciones del generador de horarios" className="grid grid-cols-3 gap-1 rounded-2xl bg-surface p-1 shadow-soft">
            {(
              [
                ["ramos", `Ramos (${seleccionadosValidos.length})`],
                [
                  "horario",
                  modo === "auto"
                    ? `Horario (${resultadoAuto.totalEncontrados})`
                    : `Horario (${seccionesActivas.length})`,
                ],
                ["paquetes", `Paquetes (${seccionesActivas.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={pestanaMovil === id}
                onClick={() => setPestanaMovil(id)}
                className={cx(
                  "min-h-10 rounded-xl py-2 text-[12.5px] font-bold transition-colors",
                  pestanaMovil === id
                    ? "bg-accent text-accent-fg shadow-soft"
                    : "text-fg-2 hover:text-fg",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Layout principal: 2 columnas en PC, pestañas en móvil ── */}
      {oferta && (
        <div className="grid items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[390px_minmax(0,1fr)]">
          {/* Columna izquierda: selector de ramos */}
          <div className={cx(pestanaMovil === "ramos" ? "block" : "hidden lg:block")}>
            <SelectorRamos
              oferta={oferta}
              infoPorCodigo={infoPorCodigo}
              seleccionados={seleccionadosValidos}
              onToggleRamo={toggleRamo}
              onCargarRecomendados={cargarRecomendados}
              onLimpiarSeleccion={() => {
                setSeleccionados([]);
                setSeleccionManual({});
                setFiltros((f) => ({ ...f, seccionesFijas: {}, paquetesExcluidos: [] }));
              }}
              modo={modo}
              filtros={filtros}
              onFijarSeccion={fijarSeccion}
              onToggleExcluirPaquete={toggleExcluirPaquete}
              seleccionManual={seleccionManual}
              seccionesManualesActivas={seccionesManuales}
              onElegirSeccionManual={elegirSeccionManual}
              onHoverSeccion={setPreviewSeccion}
              ramoExpandido={ramoExpandido}
              onExpandirRamo={setRamoExpandido}
              maxCreditos={CREDITOS_REGULAR_EIT}
              maxCreditosSobrecarga={Math.max(CREDITOS_SOBRECARGA_EIT, ctx.cur.malla.maxCreditosSemestre)}
              modoCondicional={modoCondicional}
              onToggleModoCondicional={setModoCondicional}
              tieneAvanceMalla={aprobados.size > 0}
            />
          </div>

          {/* Columna derecha: controles + grilla + resumen de paquetes */}
          <div className="min-w-0 space-y-4">
            {/* Barra de herramientas del generador */}
            <div className={cx(pestanaMovil === "horario" ? "block" : "hidden lg:block")}>
              <section className="card space-y-4 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Segmentado
                      etiqueta="Modo de armado"
                      valor={modo}
                      onChange={(m) => {
                        setModo(m);
                        if (m === "manual" && seccionesActivas.length) {
                          const map: Record<string, string> = {};
                          seccionesActivas.forEach((s) => (map[s.codigo] = s.paquete));
                          setSeleccionManual((prev) => ({ ...prev, ...map }));
                        }
                      }}
                      opciones={[
                        { valor: "auto", etiqueta: "Automático" },
                        { valor: "manual", etiqueta: "Manual" },
                      ]}
                    />

                    {modo === "auto" && (
                      <select
                        aria-label="Ordenar combinaciones por"
                        value={filtros.orden}
                        onChange={(e) =>
                          setFiltros((f) => ({ ...f, orden: e.target.value as CriterioOrden }))
                        }
                        className="rounded-full border border-line-strong bg-surface px-3 py-1.5 text-[12.5px] font-semibold text-fg"
                      >
                        <option value="god">✨ Óptimo GOD</option>
                        <option value="ventanas">Menos ventanas</option>
                        <option value="dias">Más días libres</option>
                        <option value="temprano">Terminar temprano</option>
                        <option value="tarde">Entrar más tarde</option>
                      </select>
                    )}

                    <Boton
                      ref={btnFiltrosRef}
                      variante={filtrosActivosCount > 0 ? "suave" : "secundario"}
                      tamano="sm"
                      icono={<SlidersHorizontal className="size-3.5" />}
                      onClick={() => setFiltrosAbiertos((v) => !v)}
                      aria-haspopup="dialog"
                      aria-expanded={filtrosAbiertos}
                    >
                      Filtros{filtrosActivosCount > 0 ? ` (${filtrosActivosCount})` : ""}
                    </Boton>

                    <Popover
                      ancla={btnFiltrosRef}
                      abierto={filtrosAbiertos}
                      onCerrar={() => setFiltrosAbiertos(false)}
                      ancho={300}
                    >
                      <div className="space-y-3 p-3">
                        <div>
                          <label className="label" htmlFor="filtro-sede">
                            Sede
                          </label>
                          <select
                            id="filtro-sede"
                            className="input"
                            value={filtros.sedes.length === 1 ? filtros.sedes[0] : ""}
                            onChange={(e) =>
                              setFiltros((f) => ({
                                ...f,
                                sedes: e.target.value ? [e.target.value] : [],
                              }))
                            }
                          >
                            <option value="">Todas las sedes</option>
                            {sedesDisponibles.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>

                        <Interruptor
                          checked={filtros.soloVacantesCarrera}
                          onChange={(v) => setFiltros((f) => ({ ...f, soloVacantesCarrera: v }))}
                          etiqueta="Solo vacantes de carrera"
                          descripcion="Oculta paquetes duplicados de Vacantes FG"
                        />

                        <Interruptor
                          checked={filtros.soloConVacantes}
                          onChange={(v) => setFiltros((f) => ({ ...f, soloConVacantes: v }))}
                          etiqueta="Solo con vacantes > 0"
                        />

                        <Interruptor
                          checked={filtros.ignorarAyudantiaOpcional}
                          onChange={(v) =>
                            setFiltros((f) => ({ ...f, ignorarAyudantiaOpcional: v }))
                          }
                          etiqueta="Ignorar ayudantías opcionales"
                          descripcion="Permite topes solo con ayudantías opcionales"
                        />

                        {filtros.bloquesBloqueados.length > 0 && (
                          <div className="border-t border-line pt-2.5">
                            <Boton
                              variante="peligro"
                              tamano="sm"
                              className="w-full"
                              onClick={() =>
                                setFiltros((f) => ({ ...f, bloquesBloqueados: [] }))
                              }
                            >
                              Limpiar {filtros.bloquesBloqueados.length} bloques bloqueados
                            </Boton>
                          </div>
                        )}
                      </div>
                    </Popover>
                  </div>

                  {/* Navegador de combinaciones en modo automático */}
                  {modo === "auto" && resultadoAuto.horarios.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Combinación anterior"
                        onClick={() =>
                          setIndiceAuto((i) =>
                            i > 0 ? i - 1 : resultadoAuto.horarios.length - 1,
                          )
                        }
                        className="grid size-10 place-items-center rounded-full border border-line-strong bg-surface text-fg hover:bg-surface-2"
                      >
                        <ChevronLeft aria-hidden="true" className="size-4" />
                      </button>
                      <span
                        role="status"
                        aria-live="polite"
                        aria-atomic="true"
                        className="min-w-[84px] text-center font-mono text-[12.5px] font-bold text-fg tabular"
                      >
                        <span className="sr-only">Combinación </span>
                        {indiceSeguro + 1} / {resultadoAuto.horarios.length}
                        {resultadoAuto.truncado ? "+" : ""}
                      </span>
                      <button
                        type="button"
                        aria-label="Combinación siguiente"
                        onClick={() =>
                          setIndiceAuto((i) => (i + 1) % resultadoAuto.horarios.length)
                        }
                        className="grid size-10 place-items-center rounded-full border border-line-strong bg-surface text-fg hover:bg-surface-2"
                      >
                        <ChevronRight aria-hidden="true" className="size-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Presets rápidos GOD (1-click, PC + móvil) */}
                <div
                  className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  role="group"
                  aria-label="Presets rápidos GOD"
                >
                  {PRESETS_GOD_UI.map((p) => {
                    const activo = presetActivo(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={activo}
                        title={p.descripcion}
                        onClick={() => togglePresetGod(p.id)}
                        className={cx(
                          "min-h-9 shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-bold transition-colors",
                          activo
                            ? "border-accent bg-accent text-accent-fg shadow-soft"
                            : "border-line-strong bg-surface text-fg-2 hover:border-accent/50 hover:text-fg",
                        )}
                      >
                        {p.etiqueta}
                      </button>
                    );
                  })}
                </div>

                {/* Métricas del horario activo */}
                {seccionesActivas.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                    <Insignia
                      tono={
                        metricasActivas.puntajeGod >= 85
                          ? "ok"
                          : metricasActivas.puntajeGod >= 70
                            ? "acento"
                            : "warn"
                      }
                      icono={<Zap className="size-3.5" />}
                    >
                      {metricasActivas.puntajeGod}/100 GOD
                    </Insignia>
                    <Insignia tono={metricasActivas.ventanas === 0 ? "ok" : "neutro"}>
                      {metricasActivas.ventanas}{" "}
                      {metricasActivas.ventanas === 1 ? "ventana" : "ventanas"}
                    </Insignia>
                    <Insignia tono="info">
                      {metricasActivas.diasConClases}{" "}
                      {metricasActivas.diasConClases === 1 ? "día" : "días"} con clases
                    </Insignia>
                    {metricasActivas.viernesLibre && (
                      <Insignia tono="ok">Viernes libre</Insignia>
                    )}
                    {metricasActivas.lunesLibre && (
                      <Insignia tono="ok">Lunes libre</Insignia>
                    )}
                    {rangoHorarioTexto && <Insignia tono="neutro">{rangoHorarioTexto}</Insignia>}
                    {metricasActivas.tieneSabado && <Insignia tono="warn">Incluye sábado</Insignia>}
                    {!metricasActivas.todasConVacantes && (
                      <Insignia tono="warn">Incluye sec. sin vacantes</Insignia>
                    )}
                    {modo === "auto" && resultadoAuto.horarios.length > 1 && (
                      <span className="ml-auto hidden items-center gap-1 text-[11.5px] text-fg-3 sm:inline-flex">
                        <ArrowLeft className="size-3" />
                        <ArrowRight className="size-3" /> para explorar
                      </span>
                    )}
                  </div>
                )}

                {/* Estados vacíos / diagnóstico de conflictos */}
                {seleccionadosValidos.length === 0 ? (
                  <Vacio
                    icono={<CalendarClock className="size-5" />}
                    titulo="Arma tu horario sin topes"
                    accion={
                      <Boton
                        variante="primario"
                        tamano="sm"
                        icono={<Sparkles className="size-4" />}
                        onClick={cargarRecomendados}
                      >
                        Cargar mi próximo semestre
                      </Boton>
                    }
                  >
                    Selecciona tus asignaturas en el panel{" "}
                    <span className="hidden lg:inline">izquierdo</span>
                    <span className="lg:hidden">de Ramos</span> o carga automáticamente tu próximo
                    semestre planificado.
                  </Vacio>
                ) : modo === "auto" && resultadoAuto.horarios.length === 0 ? (
                  <div role="status" aria-live="polite">
                    <Aviso tono="warn" icono={<Filter className="size-4" />}>
                      <div className="space-y-2">
                        <p className="font-bold">
                          {resultadoAuto.ramoSinOpciones
                            ? `El ramo ${resultadoAuto.ramoSinOpciones} no tiene secciones disponibles con los filtros actuales.`
                            : "No existe ninguna combinación sin topes para estos ramos con los filtros actuales."}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {tienePresetsHorarios && (
                            <Boton
                              variante="secundario"
                              tamano="sm"
                              onClick={() =>
                                setFiltros((f) => ({
                                  ...f,
                                  presets: (f.presets ?? []).filter(
                                    (p) => p !== "viernesLibre" && p !== "sinBloqueA" && p !== "soloManana",
                                  ),
                                }))
                              }
                            >
                              Quitar presets horarios
                            </Boton>
                          )}
                          {filtros.bloquesBloqueados.length > 0 && (
                            <Boton
                              variante="secundario"
                              tamano="sm"
                              onClick={() =>
                                setFiltros((f) => ({ ...f, bloquesBloqueados: [] }))
                              }
                            >
                              Limpiar bloqueos ({filtros.bloquesBloqueados.length})
                            </Boton>
                          )}
                          {filtros.soloConVacantes && (
                            <Boton
                              variante="secundario"
                              tamano="sm"
                              onClick={() =>
                                setFiltros((f) => ({ ...f, soloConVacantes: false }))
                              }
                            >
                              Incluir sin vacantes
                            </Boton>
                          )}
                          {!filtros.ignorarAyudantiaOpcional && (
                            <Boton
                              variante="secundario"
                              tamano="sm"
                              onClick={() =>
                                setFiltros((f) => ({ ...f, ignorarAyudantiaOpcional: true }))
                              }
                            >
                              Ignorar ayudantías opcionales
                            </Boton>
                          )}
                          {Object.keys(filtros.seccionesFijas).length > 0 && (
                            <Boton
                              variante="secundario"
                              tamano="sm"
                              onClick={() =>
                                setFiltros((f) => ({ ...f, seccionesFijas: {} }))
                              }
                            >
                              Soltar secciones fijadas
                            </Boton>
                          )}
                        </div>
                      </div>
                    </Aviso>
                  </div>
                ) : null}

                {/* Grilla semanal (PC) / por día (móvil) */}
                {seleccionadosValidos.length > 0 && (
                  <GrillaHorario
                    secciones={seccionesActivas}
                    codigosOrden={seleccionadosValidos}
                    bloquesBloqueados={bloquesEfectivos}
                    onToggleBloqueo={toggleBloqueo}
                    previewSeccion={previewSeccion}
                    ignorarAyudantiaOpcional={filtros.ignorarAyudantiaOpcional}
                    onClickRamo={(cod) => {
                      setRamoExpandido(cod);
                      setPestanaMovil("ramos");
                    }}
                  />
                )}
              </section>
            </div>

            {/* Panel de resumen de paquetes y favoritos */}
            <div className={cx(pestanaMovil === "paquetes" ? "block" : "hidden lg:block")}>
              <PanelResumen
                secciones={seccionesActivas}
                codigosOrden={seleccionadosValidos}
                infoPorCodigo={infoPorCodigo}
                periodo={oferta.periodo}
                carrera={ctx.cur.malla.carrera}
                horariosAuto={modo === "auto" ? resultadoAuto.horarios : undefined}
                indiceAuto={indiceSeguro}
                onCambiarIndiceAuto={setIndiceAuto}
                favoritos={favoritos}
                esFavoritoActual={esFavoritoActual}
                onToggleFavorito={toggleFavorito}
                onCargarFavorito={cargarFavorito}
                onEliminarFavorito={(id) =>
                  setFavoritos((prev) => prev.filter((f) => f.id !== id))
                }
                onLlevarANotas={llevarANotas}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
