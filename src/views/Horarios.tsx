import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bookmark,
  BookmarkPlus,
  CalendarClock,
  CalendarOff,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Upload,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { aprobadosSet } from "../core/academic";
import { analizarRamoEnMalla, codigosRecomendadosDelPlan } from "../core/horarios/malla";
import {
  aplicarPresetGod,
  bloquesDeReglas,
  bloquesEfectivosBloqueados,
  calcularMetricas,
  detectarTopesAyudantias,
  filtrarSeccionesRamo,
  filtrosPorDefecto,
  generarHorariosConAyudantias,
  preferenciasPuntajePorDefecto,
  ramoModoAyudante,
  resolverSeccionesAyudante,
  verificarTopeSeccion,
} from "../core/horarios/motor";
import { leerArchivoOferta } from "../core/horarios/parser";
import {
  BLOQUES_UDP,
  DIAS_SEMANA,
  type BloqueId,
  type CriterioOrden,
  type DiaSemana,
  type FiltrosGenerador,
  type HorarioFavorito,
  type NivelPrioridad,
  type OfertaAcademica,
  type PreferenciasPuntaje,
  type PresetGod,
  type SeccionOferta,
} from "../core/horarios/types";
import { MALLAS_DISPONIBLES, opcionMalla, useApp, useCtx } from "../store/app";
import { agregarRamoAPeriodo, obtenerPeriodo } from "../store/mutaciones";
import { escribirLocal, leerLocal, pedirTexto, toast, useUI } from "../store/ui";
import { Popover } from "../ui/overlays";
import { Aviso, Boton, Insignia, Interruptor, Segmentado, Vacio, cx } from "../ui/primitives";
import { TutorialGuia, type PasoTutorial } from "../ui/TutorialGuia";
import { GrillaHorario } from "./horarios/GrillaHorario";
import { HorarioActual } from "./horarios/HorarioActual";
import { PanelResumen } from "./horarios/PanelResumen";
import { SelectorRamos } from "./horarios/SelectorRamos";
import { SimularToma } from "./horarios/SimularToma";

const KEY_ESTADO = "notas.v1.horarios.estado";
const KEY_FAVS = "notas.v1.horarios.favs";
const KEY_CUSTOM = "notas.v1.horarios.ofertaCustom";

const PASOS_HORARIOS_ARMAR: PasoTutorial[] = [
  {
    titulo: "Elige tus ramos",
    descripcion:
      "Busca tus asignaturas en el panel de la izquierda o usa «Próximo sem.» para cargar automáticamente las que te corresponden según tu malla.",
  },
  {
    titulo: "Explora combinaciones sin topes",
    descripcion:
      "En modo Automático ordenamos los mejores horarios posibles. Usa las flechas para comparar opciones y los botones rápidos (como Viernes libre o Sin 08:30) para filtrar.",
  },
  {
    titulo: "Bloquea horas o fija secciones",
    descripcion:
      "Toca cualquier bloque libre en la grilla para bloquear esa hora, o expande un ramo a la izquierda para fijar un profesor o excluir una sección.",
  },
  {
    titulo: "Guarda o copia tus paquetes",
    descripcion:
      "Copia los códigos de paquete para pegarlos en el portal UDP, o presiona «Llevar a Notas» para guardarlo como tu semestre actual.",
  },
];

const DESCRIPCION_MODO: Record<"auto" | "manual" | "simular", string> = {
  auto: "Elige tus ramos a la izquierda y recorre combinaciones sin topes ordenadas según tus preferencias.",
  manual: "Expande cada ramo a la izquierda para elegir manualmente la sección que prefieras.",
  simular: "Practica tu inscripción paso a paso: si una sección se llena en el portal, márcala «Sin cupo» para recalcular al instante.",
};

const PRESETS_RAPIDOS_UI: { id: PresetGod; etiqueta: string; descripcion: string; icono: LucideIcon }[] = [
  { id: "optimoGod", etiqueta: "Óptimo", descripcion: "Minimiza ventanas, días en campus y bloques extremos", icono: Zap },
  { id: "menosDias", etiqueta: "Menos días", descripcion: "Compacta en la menor cantidad de días en campus", icono: CalendarRange },
  { id: "viernesLibre", etiqueta: "Viernes libre", descripcion: "Bloquea todos los bloques del viernes", icono: CalendarOff },
  { id: "sinBloqueA", etiqueta: "Sin 08:30 (Bloque A)", descripcion: "Evita clases a las 08:30", icono: Clock },
  { id: "soloManana", etiqueta: "Solo mañana", descripcion: "Solo bloques A–D (08:30 a 14:20)", icono: Sun },
];

const PREGUNTAS_PUNTAJE: {
  campo: Exclude<keyof PreferenciasPuntaje, "diaLibrePreferido">;
  pregunta: string;
  detalle: string;
}[] = [
  { campo: "evitarVentanas", pregunta: "Evitar ventanas entre clases", detalle: "Penaliza huecos libres entre bloques del mismo día" },
  { campo: "menosDias", pregunta: "Ir menos días al campus", detalle: "Prefiere concentrar clases en 3–4 días" },
  { campo: "evitarMadrugar", pregunta: "Evitar madrugar (08:30)", detalle: "Penaliza clases en bloque A" },
  { campo: "evitarTarde", pregunta: "Evitar salir tarde", detalle: "Penaliza bloques G, H e I" },
];

const NIVELES_PRIORIDAD: { valor: NivelPrioridad; etiqueta: string }[] = [
  { valor: "bajo", etiqueta: "Poco" },
  { valor: "normal", etiqueta: "Normal" },
  { valor: "alto", etiqueta: "Mucho" },
];

/** Topes de créditos oficiales UDP/EIT (Art. 16 Regl. Pregrado UDP: 36 cr regular, hasta 42 cr sobrecarga). */
export const CREDITOS_REGULAR_EIT = 36;
export const CREDITOS_SOBRECARGA_EIT = 42;

interface EstadoGuardado {
  seleccionados: string[];
  filtros: FiltrosGenerador;
  modo: "auto" | "manual" | "simular";
  seleccionManual: Record<string, string>;
  modoCondicional?: boolean;
  modoAyudante?: boolean;
  incluirLabAyudante?: boolean;
  ayudantiasSeleccionadas?: string[];
  ayudantiasPaquetes?: Record<string, string[]>;
}

function cargarEstadoInicial(): EstadoGuardado {
  const def: EstadoGuardado = {
    seleccionados: [],
    filtros: filtrosPorDefecto(),
    modo: "auto",
    seleccionManual: {},
    modoCondicional: false,
    modoAyudante: false,
    incluirLabAyudante: false,
    ayudantiasSeleccionadas: [],
    ayudantiasPaquetes: {},
  };
  const raw = leerLocal(KEY_ESTADO);
  if (!raw) return def;
  try {
    const p = JSON.parse(raw) as Partial<EstadoGuardado>;
    return {
      seleccionados: Array.isArray(p.seleccionados) ? p.seleccionados : [],
      filtros: { ...filtrosPorDefecto(), ...(p.filtros ?? {}) },
      modo: p.modo === "manual" || p.modo === "simular" ? p.modo : "auto",
      seleccionManual: p.seleccionManual && typeof p.seleccionManual === "object" ? p.seleccionManual : {},
      modoCondicional: Boolean(p.modoCondicional),
      modoAyudante: Boolean(p.modoAyudante),
      incluirLabAyudante: Boolean(p.incluirLabAyudante),
      ayudantiasSeleccionadas: Array.isArray(p.ayudantiasSeleccionadas) ? p.ayudantiasSeleccionadas : [],
      ayudantiasPaquetes:
        p.ayudantiasPaquetes && typeof p.ayudantiasPaquetes === "object" ? p.ayudantiasPaquetes : {},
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
  const [modo, setModo] = useState<"auto" | "manual" | "simular">(inicial.modo);
  const [modoCondicional, setModoCondicional] = useState<boolean>(Boolean(inicial.modoCondicional));
  const [modoAyudante, setModoAyudante] = useState<boolean>(Boolean(inicial.modoAyudante));
  const [incluirLabAyudante, setIncluirLabAyudante] = useState<boolean>(Boolean(inicial.incluirLabAyudante));
  const [ayudantiasSeleccionadas, setAyudantiasSeleccionadas] = useState<string[]>(inicial.ayudantiasSeleccionadas ?? []);
  const [ayudantiasPaquetes, setAyudantiasPaquetes] = useState<Record<string, string[]>>(
    inicial.ayudantiasPaquetes ?? {},
  );
  const [nombreOpcion, setNombreOpcion] = useState("");
  const [opcionesMovilAbiertas, setOpcionesMovilAbiertas] = useState(false);
  const [seleccionManual, setSeleccionManual] = useState<Record<string, string>>(inicial.seleccionManual);
  const periodoNotasActual = obtenerPeriodo(ctx.st, "regular", ctx.st.semestreActual);
  const ramosNotasCount = periodoNotasActual?.ramos.length ?? 0;
  const tienePaquetesEnNotas = Boolean(periodoNotasActual?.ramos.some((e) => Boolean(e.paquete)));
  const [seccionHorarios, setSeccionHorarios] = useState<"actual" | "armar">(() =>
    tienePaquetesEnNotas ? "actual" : "armar",
  );
  const [indiceAuto, setIndiceAuto] = useState(0);
  const [favoritos, setFavoritos] = useState<HorarioFavorito[]>(() => cargarFavoritos());
  const [previewSeccion, setPreviewSeccion] = useState<SeccionOferta | null>(null);
  const [ramoExpandido, setRamoExpandido] = useState<string | null>(null);
  const [pestanaMovil, setPestanaMovil] = useState<"ramos" | "horario" | "paquetes">("ramos");
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [puntajeAbierto, setPuntajeAbierto] = useState(false);

  const btnFiltrosRef = useRef<HTMLButtonElement>(null);
  const btnPuntajeRef = useRef<HTMLButtonElement>(null);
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
      JSON.stringify({
        seleccionados,
        filtros,
        modo,
        seleccionManual,
        modoCondicional,
        modoAyudante,
        incluirLabAyudante,
        ayudantiasSeleccionadas,
        ayudantiasPaquetes,
      }),
    );
  }, [
    seleccionados,
    filtros,
    modo,
    seleccionManual,
    modoCondicional,
    modoAyudante,
    incluirLabAyudante,
    ayudantiasSeleccionadas,
    ayudantiasPaquetes,
  ]);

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

  // Ramos aprobados seleccionados en Modo Ayudante (proyectados solo a bloques de ayudantía/lab + cátedra ref.)
  const ayudantiasValidas = useMemo(() => {
    if (!modoAyudante) return [];
    const selSet = new Set(seleccionadosValidos);
    return ayudantiasSeleccionadas.filter((c) => {
      if (selSet.has(c) || !ramosPorCodigo.has(c)) return false;
      if (infoPorCodigo.get(c)?.estado !== "aprobado") return false;
      return ramoModoAyudante(ramosPorCodigo.get(c)!, incluirLabAyudante).secciones.length > 0;
    });
  }, [modoAyudante, ayudantiasSeleccionadas, seleccionadosValidos, ramosPorCodigo, infoPorCodigo, incluirLabAyudante]);

  const codigosActivos = useMemo(
    () => [...seleccionadosValidos, ...ayudantiasValidas],
    [seleccionadosValidos, ayudantiasValidas],
  );

  const ramosRegulares = useMemo(
    () => seleccionadosValidos.map((c) => ramosPorCodigo.get(c)!),
    [seleccionadosValidos, ramosPorCodigo],
  );

  // Mapa efectivo de secciones elegidas para cada ramo en Modo Ayudante (soporta múltiples secciones por ramo)
  const ayudantiasPaquetesEfectivos = useMemo(() => {
    const res: Record<string, string[]> = {};
    for (const c of ayudantiasValidas) {
      const base = ramosPorCodigo.get(c);
      if (!base) continue;
      const proy = ramoModoAyudante(base, incluirLabAyudante);
      const elegibles = filtrarSeccionesRamo(proy, {
        ...filtros,
        soloConVacantes: false,
        bloquesBloqueados: [],
        diasBloqueados: [],
        desdeBloque: null,
        hastaBloque: null,
        presets: [],
        seccionesFijas: {},
        paquetesExcluidos: [],
      });
      const validosSet = new Set(elegibles.map((s) => s.paquete));
      if (Object.prototype.hasOwnProperty.call(ayudantiasPaquetes, c)) {
        res[c] = (ayudantiasPaquetes[c] ?? []).filter((p) => validosSet.has(p));
      } else if (elegibles.length > 0) {
        // Compatibilidad con estado guardado previo: seleccionar la primera sección disponible
        res[c] = [elegibles[0].paquete];
      } else {
        res[c] = [];
      }
    }
    return res;
  }, [ayudantiasValidas, ayudantiasPaquetes, ramosPorCodigo, incluirLabAyudante, filtros]);

  const seccionesAyudanteActivas = useMemo(
    () => resolverSeccionesAyudante(ramosPorCodigo, ayudantiasPaquetesEfectivos, incluirLabAyudante),
    [ramosPorCodigo, ayudantiasPaquetesEfectivos, incluirLabAyudante],
  );

  const ramosSeleccionados = useMemo(
    () => [
      ...ramosRegulares,
      ...ayudantiasValidas.map((c) => ramoModoAyudante(ramosPorCodigo.get(c)!, incluirLabAyudante)),
    ],
    [ramosRegulares, ayudantiasValidas, ramosPorCodigo, incluirLabAyudante],
  );

  // Generación automática sin topes en ramos regulares + ayudantías multi-sección (permitiendo topes con alerta)
  const resultadoAuto = useMemo(() => {
    if (modo !== "auto" || (!ramosRegulares.length && !seccionesAyudanteActivas.length)) {
      return { horarios: [], totalEncontrados: 0, truncado: false };
    }
    return generarHorariosConAyudantias(ramosRegulares, seccionesAyudanteActivas, filtros, 300);
  }, [modo, ramosRegulares, seccionesAyudanteActivas, filtros]);

  const indiceSeguro =
    resultadoAuto.horarios.length > 0
      ? Math.min(indiceAuto, resultadoAuto.horarios.length - 1)
      : 0;

  // Resetear índice cuando cambian los ramos o filtros
  useEffect(() => {
    setIndiceAuto(0);
  }, [codigosActivos.join(","), seccionesAyudanteActivas.map((s) => s.paquete).join(","), filtros]);

  // Secciones activas en modo manual (ramos regulares + ayudantías multi-sección elegidas)
  const seccionesManuales = useMemo(() => {
    const res: SeccionOferta[] = [];
    for (const r of ramosRegulares) {
      const elegibles = filtrarSeccionesRamo(r, {
        ...filtros,
        seccionesFijas: {},
        paquetesExcluidos: [],
      });
      const paq = seleccionManual[r.codigo];
      const encontrada = elegibles.find((s) => s.paquete === paq);
      if (encontrada) res.push(encontrada);
    }
    return [...res, ...seccionesAyudanteActivas];
  }, [ramosRegulares, seccionesAyudanteActivas, filtros, seleccionManual]);

  const seccionesActivas: SeccionOferta[] =
    modo === "auto"
      ? (resultadoAuto.horarios[indiceSeguro]?.secciones ?? [])
      : seccionesManuales;

  const topesAyudantia = useMemo(
    () =>
      detectarTopesAyudantias(
        seccionesActivas,
        filtros.ignorarAyudantiaOpcional,
        Boolean(filtros.ignorarAyudantias),
        filtros.ignorarAyudantiasRamos,
      ),
    [
      seccionesActivas,
      filtros.ignorarAyudantiaOpcional,
      filtros.ignorarAyudantias,
      filtros.ignorarAyudantiasRamos,
    ],
  );

  const metricasActivas = useMemo(
    () =>
      modo === "auto" && resultadoAuto.horarios[indiceSeguro]
        ? resultadoAuto.horarios[indiceSeguro].metricas
        : calcularMetricas(
            seccionesActivas,
            filtros.ignorarAyudantiaOpcional,
            Boolean(filtros.ignorarAyudantias),
            filtros.ignorarAyudantiasRamos,
            filtros.preferenciasPuntaje,
          ),
    [
      modo,
      resultadoAuto,
      indiceSeguro,
      seccionesActivas,
      filtros.ignorarAyudantiaOpcional,
      filtros.ignorarAyudantias,
      filtros.ignorarAyudantiasRamos,
      filtros.preferenciasPuntaje,
    ],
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
  const autoElegirEnManual = (ramo: (typeof ramosSeleccionados)[number]) => {
    if (modo !== "manual") return;
    const elegibles = filtrarSeccionesRamo(ramo, {
      ...filtros,
      seccionesFijas: {},
      paquetesExcluidos: [],
    });
    const sinTope = elegibles.find(
      (sec) =>
        !verificarTopeSeccion(
          seccionesManuales,
          sec,
          filtros.ignorarAyudantiaOpcional,
          Boolean(filtros.ignorarAyudantias),
          filtros.ignorarAyudantiasRamos,
        ).tope,
    );
    if (sinTope) {
      setSeleccionManual((prev) => ({ ...prev, [ramo.codigo]: sinTope.paquete }));
    } else {
      setRamoExpandido(ramo.codigo);
    }
  };

  const toggleRamo = (codigo: string) => {
    setSeleccionados((prev) => {
      const existe = prev.includes(codigo);
      if (existe) {
        setFiltros((f) => {
          const nf = { ...f.seccionesFijas };
          delete nf[codigo];
          return {
            ...f,
            seccionesFijas: nf,
            ignorarAyudantiasRamos: (f.ignorarAyudantiasRamos ?? []).filter((c) => c !== codigo),
          };
        });
        return prev.filter((c) => c !== codigo);
      }
      const r = ramosPorCodigo.get(codigo);
      if (r) autoElegirEnManual(r);
      return [...prev, codigo];
    });
  };

  const toggleAyudantia = (codigo: string) => {
    setAyudantiasSeleccionadas((prev) => {
      const existe = prev.includes(codigo);
      if (existe) {
        setAyudantiasPaquetes((ap) => {
          const next = { ...ap };
          delete next[codigo];
          return next;
        });
        return prev.filter((c) => c !== codigo);
      }
      const r = ramosPorCodigo.get(codigo);
      if (r) {
        const proy = ramoModoAyudante(r, incluirLabAyudante);
        const elegibles = filtrarSeccionesRamo(proy, {
          ...filtros,
          soloConVacantes: false,
          bloquesBloqueados: [],
          diasBloqueados: [],
          desdeBloque: null,
          hastaBloque: null,
          presets: [],
          seccionesFijas: {},
          paquetesExcluidos: [],
        });
        if (elegibles.length > 0) {
          setAyudantiasPaquetes((ap) => ({
            ...ap,
            [codigo]: ap[codigo]?.length ? ap[codigo] : [elegibles[0].paquete],
          }));
        }
        setRamoExpandido(codigo);
      }
      return [...prev, codigo];
    });
  };

  const togglePaqueteAyudantia = (codigo: string, paquete: string) => {
    setAyudantiasPaquetes((prev) => {
      const actuales = prev[codigo] ?? ayudantiasPaquetesEfectivos[codigo] ?? [];
      const existe = actuales.includes(paquete);
      const siguientes = existe
        ? actuales.filter((p) => p !== paquete)
        : [...actuales, paquete];
      return { ...prev, [codigo]: siguientes };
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
  const bloquesReglaSet = useMemo(() => new Set(bloquesDeReglas(filtros)), [filtros]);

  const toggleBloqueo = (clave: string) => {
    if (bloquesReglaSet.has(clave) && !filtros.bloquesBloqueados.includes(clave)) {
      toast("Bloque restringido por un filtro o preset activo. Desactívalo para liberarlo.", "info");
      return;
    }
    setFiltros((f) => {
      const set = new Set(f.bloquesBloqueados);
      if (set.has(clave)) set.delete(clave);
      else set.add(clave);
      return { ...f, bloquesBloqueados: [...set] };
    });
  };

  const toggleDiaBloqueado = (dia: DiaSemana) => {
    setFiltros((f) => {
      const set = new Set<DiaSemana>(f.diasBloqueados ?? []);
      if (set.has(dia)) set.delete(dia);
      else set.add(dia);
      return { ...f, diasBloqueados: [...set] };
    });
  };

  const prefPuntaje = useMemo(
    () => ({ ...preferenciasPuntajePorDefecto(), ...(filtros.preferenciasPuntaje ?? {}) }),
    [filtros.preferenciasPuntaje],
  );

  const puntajePersonalizado = useMemo(() => {
    const def = preferenciasPuntajePorDefecto();
    return (
      prefPuntaje.evitarVentanas !== def.evitarVentanas ||
      prefPuntaje.menosDias !== def.menosDias ||
      prefPuntaje.evitarMadrugar !== def.evitarMadrugar ||
      prefPuntaje.evitarTarde !== def.evitarTarde ||
      prefPuntaje.diaLibrePreferido !== def.diaLibrePreferido
    );
  }, [prefPuntaje]);

  const actualizarPrefPuntaje = <K extends keyof PreferenciasPuntaje>(
    campo: K,
    valor: PreferenciasPuntaje[K],
  ) => {
    setFiltros((f) => ({
      ...f,
      preferenciasPuntaje: {
        ...preferenciasPuntajePorDefecto(),
        ...(f.preferenciasPuntaje ?? {}),
        [campo]: valor,
      },
    }));
  };

  const limpiarFiltrosHorarios = () => {
    setFiltros((f) => ({
      ...filtrosPorDefecto(),
      orden: f.orden,
      preferenciasPuntaje: f.preferenciasPuntaje,
      seccionesFijas: f.seccionesFijas,
      paquetesExcluidos: f.paquetesExcluidos,
    }));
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

  const toggleIgnorarAyudantiaRamo = (codigo: string) => {
    setFiltros((f) => {
      const set = new Set(f.ignorarAyudantiasRamos ?? []);
      if (set.has(codigo)) set.delete(codigo);
      else set.add(codigo);
      return { ...f, ignorarAyudantiasRamos: [...set] };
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

  const idActual = seccionesActivas
    .map((s) => (s.esPostulacionAyudante ? `ayud:${s.paquete}` : s.paquete))
    .sort()
    .join("|");
  const esFavoritoActual = Boolean(idActual) && favoritos.some((f) => f.id === idActual);

  const guardarOpcion = (nombreDirecto?: string) => {
    if (!seccionesActivas.length) return;
    if (esFavoritoActual) {
      toast("Esta combinación ya está guardada en tus opciones.", "info");
      return;
    }
    const nombreLimpio = (nombreDirecto ?? nombreOpcion).trim() || `Opción ${favoritos.length + 1}`;
    const ayudPaqs = seccionesActivas
      .filter((s) => s.esPostulacionAyudante)
      .map((s) => s.paquete);
    setFavoritos((prev) => [
      {
        id: idActual,
        nombre: nombreLimpio,
        fecha: new Date().toISOString().slice(0, 10),
        paquetes: seccionesActivas.map((s) => s.paquete),
        ...(ayudPaqs.length ? { ayudantiasPaquetes: ayudPaqs } : {}),
        resumen: {
          ventanas: metricasActivas.ventanas,
          diasConClases: metricasActivas.diasConClases,
          puntajeGod: metricasActivas.puntajeGod,
          totalRamos: seccionesActivas.length,
        },
      },
      ...prev,
    ]);
    setNombreOpcion("");
    toast(`Opción guardada: ${nombreLimpio}`);
  };

  const toggleFavorito = async () => {
    if (!seccionesActivas.length) return;
    if (esFavoritoActual) {
      setFavoritos((prev) => prev.filter((f) => f.id !== idActual));
      toast("Opción eliminada de guardadas", "info");
      return;
    }
    const nombre = await pedirTexto({
      titulo: "Guardar opción de horario",
      mensaje: "Dale un nombre corto para comparar esta combinación después.",
      aceptar: "Guardar",
      campo: {
        etiqueta: "Nombre",
        valor: `Opción ${favoritos.length + 1}`,
        placeholder: "Ej. Opción A / Sin viernes",
      },
    });
    if (!nombre) return;
    guardarOpcion(nombre);
  };

  const cargarFavorito = (fav: HorarioFavorito) => {
    if (!oferta) return;
    const ayudSetFav = new Set(fav.ayudantiasPaquetes ?? []);
    const paqRegularesSet = new Set(fav.paquetes.filter((p) => !ayudSetFav.has(p)));
    const codigos: string[] = [];
    const manual: Record<string, string> = {};
    const ayudCodigos: string[] = [];
    const ayudMap: Record<string, string[]> = {};

    for (const r of oferta.ramos) {
      const secReg = r.secciones.find((s) => paqRegularesSet.has(s.paquete));
      if (secReg) {
        codigos.push(r.codigo);
        manual[r.codigo] = secReg.paquete;
      }
      const secsAyud = r.secciones.filter((s) => ayudSetFav.has(s.paquete));
      if (secsAyud.length > 0) {
        ayudCodigos.push(r.codigo);
        ayudMap[r.codigo] = secsAyud.map((s) => s.paquete);
      }
    }

    if (!codigos.length && !ayudCodigos.length) {
      toast("Los paquetes de esta opción no están en la oferta cargada.", "error");
      return;
    }
    setSeleccionados(codigos);
    setSeleccionManual(manual);
    if (ayudCodigos.length > 0) {
      setModoAyudante(true);
      setAyudantiasSeleccionadas(ayudCodigos);
      setAyudantiasPaquetes(ayudMap);
    } else {
      setAyudantiasSeleccionadas([]);
      setAyudantiasPaquetes({});
    }
    setModo("manual");
    setPestanaMovil("horario");
    toast(`Cargada: ${fav.nombre}`);
  };

  const llevarANotas = () => {
    if (!seccionesActivas.length) return;
    let agregados = 0;
    let omitidos = 0;
    mutar("Llevar horario a Notas", (c) => {
      const p = obtenerPeriodo(c.st, "regular", c.st.semestreActual, true)!;
      const yaUsados = new Set(p.ramos.map((e) => e.id));
      for (const sec of seccionesActivas) {
        if (sec.esPostulacionAyudante) continue;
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
          entrada.paquete = sec.paquete;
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

  const asignarPaqueteEnNotas = (entradaUid: string, paquete: string | undefined) => {
    mutar("Asignar sección en horario actual", (c) => {
      const p = obtenerPeriodo(c.st, "regular", c.st.semestreActual);
      const entrada = p?.ramos.find((e) => e.uid === entradaUid);
      if (entrada) entrada.paquete = paquete;
    });
  };

  const abrirActualEnGenerador = (codigos: string[], manual: Record<string, string>) => {
    if (codigos.length) {
      setSeleccionados(codigos);
      if (Object.keys(manual).length) {
        setSeleccionManual((prev) => ({ ...prev, ...manual }));
        setModo("manual");
      }
    }
    setSeccionHorarios("armar");
    setPestanaMovil("horario");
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
    (filtros.ignorarAyudantias ? 1 : 0) +
    (filtros.ignorarAyudantiasRamos?.length ?? 0) +
    (filtros.diasBloqueados?.length ?? 0) +
    (filtros.desdeBloque ? 1 : 0) +
    (filtros.hastaBloque ? 1 : 0) +
    (typeof filtros.maxVentanas === "number" ? 1 : 0) +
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
      {/* ── Cabecera contextual: compacta en móvil (plegable), completa en escritorio ── */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Insignia tono="acento" icono={<CalendarClock className="size-3.5" />}>
              Oferta {oferta?.periodo ?? "—"}
            </Insignia>
            <span className="hidden lg:inline-flex">
              <Insignia tono="ok" icono={<CheckCircle2 className="size-3.5" />}>
                Evaluando con: {mallaActual.nombreCorto}
              </Insignia>
            </span>
            <div className="hidden lg:block">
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
            </div>
            {oferta && (
              <span className="hidden text-[12.5px] font-medium text-fg-2 lg:inline">
                {oferta.ramos.length} asignaturas · {oferta.fuente}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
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
            {seccionHorarios === "armar" && modo !== "simular" && (
              <TutorialGuia
                id="horarios-armar"
                titulo="Cómo armar tu horario"
                etiquetaBoton="Ver guía"
                pasos={PASOS_HORARIOS_ARMAR}
              />
            )}
            <div className="hidden lg:block">
              <Boton
                variante="secundario"
                tamano="sm"
                icono={<Upload className="size-3.5" />}
                onClick={() => inputArchivoRef.current?.click()}
              >
                Subir Excel
              </Boton>
            </div>
            <div className="lg:hidden">
              <Boton
                variante={opcionesMovilAbiertas ? "suave" : "secundario"}
                tamano="sm"
                aria-expanded={opcionesMovilAbiertas}
                icono={<SlidersHorizontal className="size-3.5" />}
                onClick={() => setOpcionesMovilAbiertas((v) => !v)}
              >
                Opciones
              </Boton>
            </div>
          </div>
        </div>

        {opcionesMovilAbiertas && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-3 lg:hidden">
            <Insignia tono="ok" icono={<CheckCircle2 className="size-3.5" />}>
              {mallaActual.nombreCorto}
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
            <Boton
              variante="secundario"
              tamano="sm"
              icono={<Upload className="size-3.5" />}
              onClick={() => inputArchivoRef.current?.click()}
            >
              Subir Excel
            </Boton>
          </div>
        )}
      </div>

      {errorCarga && !oferta && (
        <Aviso tono="danger" icono={<AlertTriangle className="size-4" />}>
          {errorCarga}
        </Aviso>
      )}

      {/* ── Selector principal: Mi horario actual (desde Notas) vs Armar horario ── */}
      {oferta && (
        <div className="scroll-x flex max-w-full items-center justify-between gap-2 pb-0.5">
          <Segmentado
            etiqueta="Sección de horarios"
            valor={seccionHorarios}
            onChange={setSeccionHorarios}
            opciones={[
              {
                valor: "actual",
                etiqueta: `Mi horario actual${ramosNotasCount > 0 ? ` (${ramosNotasCount})` : ""}`,
              },
              { valor: "armar", etiqueta: "Armar horario" },
            ]}
          />
        </div>
      )}

      {/* ── Sección 1: Mi horario actual según ramos llevados a Notas ── */}
      {oferta && seccionHorarios === "actual" && (
        <HorarioActual
          ctx={ctx}
          oferta={oferta}
          onAsignarPaquete={asignarPaqueteEnNotas}
          onAbrirEnGenerador={abrirActualEnGenerador}
          onIrANotas={() => irA("notas")}
          onIrAArmar={() => setSeccionHorarios("armar")}
        />
      )}

      {/* ── Switcher móvil sticky (Ramos / Horario / Paquetes) ── */}
      {oferta && seccionHorarios === "armar" && (
        <div className="sticky top-[62px] z-20 -mx-1 bg-bg/90 px-1 py-1.5 backdrop-blur-md lg:hidden">
          <div role="group" aria-label="Secciones del generador de horarios" className="grid grid-cols-3 gap-1 rounded-2xl bg-surface p-1 shadow-soft">
            {(
              [
                ["ramos", `Ramos (${codigosActivos.length})`],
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
      {oferta && seccionHorarios === "armar" && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[390px_minmax(0,1fr)]">
          {/* Columna izquierda: selector de ramos */}
          <div className={cx("min-w-0", pestanaMovil === "ramos" ? "block" : "hidden lg:block")}>
            <SelectorRamos
              oferta={oferta}
              infoPorCodigo={infoPorCodigo}
              seleccionados={seleccionadosValidos}
              onToggleRamo={toggleRamo}
              onCargarRecomendados={cargarRecomendados}
              onLimpiarSeleccion={() => {
                setSeleccionados([]);
                setAyudantiasSeleccionadas([]);
                setAyudantiasPaquetes({});
                setSeleccionManual({});
                setFiltros((f) => ({ ...f, seccionesFijas: {}, paquetesExcluidos: [], ignorarAyudantiasRamos: [] }));
              }}
              modo={modo === "manual" ? "manual" : "auto"}
              filtros={filtros}
              onFijarSeccion={fijarSeccion}
              onToggleExcluirPaquete={toggleExcluirPaquete}
              onToggleIgnorarAyudantiaRamo={toggleIgnorarAyudantiaRamo}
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
              modoAyudante={modoAyudante}
              onToggleModoAyudante={setModoAyudante}
              incluirLabAyudante={incluirLabAyudante}
              onToggleIncluirLabAyudante={setIncluirLabAyudante}
              ayudantiasSeleccionadas={ayudantiasValidas}
              ayudantiasPaquetes={ayudantiasPaquetesEfectivos}
              onToggleAyudantia={toggleAyudantia}
              onTogglePaqueteAyudantia={togglePaqueteAyudantia}
              seccionesActivas={seccionesActivas}
              onIrAMalla={() => irA("malla")}
            />
          </div>

          {/* Columna derecha: controles + grilla + resumen de paquetes */}
          <div className="min-w-0 space-y-4">
            {/* Barra de herramientas del generador */}
            <div className={cx(pestanaMovil === "horario" ? "block" : "hidden lg:block")}>
              <section className="card space-y-4 p-4 sm:p-5">
                {/* Barra de herramientas principal: modo + navegación */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0 max-w-full">
                    <div className="scroll-x max-w-full">
                      <Segmentado
                        etiqueta="Modo de armado"
                        valor={modo}
                        onChange={(m) => {
                          setModo(m);
                          if (m === "manual" && seccionesActivas.length) {
                            const map: Record<string, string> = {};
                            seccionesActivas.forEach((s) => {
                              if (!s.esPostulacionAyudante) map[s.codigo] = s.paquete;
                            });
                            setSeleccionManual((prev) => ({ ...prev, ...map }));
                          }
                        }}
                        opciones={[
                          { valor: "auto", etiqueta: "Automático" },
                          { valor: "manual", etiqueta: "Manual" },
                          { valor: "simular", etiqueta: "Simular toma" },
                        ]}
                      />
                    </div>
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
                        className="grid size-9 place-items-center rounded-full border border-line-strong bg-surface text-fg hover:bg-surface-2"
                      >
                        <ChevronLeft aria-hidden="true" className="size-4" />
                      </button>
                      <span
                        role="status"
                        aria-live="polite"
                        aria-atomic="true"
                        className="min-w-[82px] text-center font-mono text-[12.5px] font-bold text-fg tabular"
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
                        className="grid size-9 place-items-center rounded-full border border-line-strong bg-surface text-fg hover:bg-surface-2"
                      >
                        <ChevronRight aria-hidden="true" className="size-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Explicación breve del modo activo */}
                <p className="text-[12.5px] text-fg-2">{DESCRIPCION_MODO[modo]}</p>

                {/* Controles de orden, filtros y preferencias */}
                <div className="flex flex-wrap items-center gap-2">
                  {modo !== "manual" && (
                    <select
                      aria-label="Ordenar combinaciones por"
                      value={filtros.orden}
                      onChange={(e) =>
                        setFiltros((f) => ({ ...f, orden: e.target.value as CriterioOrden }))
                      }
                      className="min-w-0 max-w-full rounded-full border border-line-strong bg-surface px-3 py-1.5 text-[12.5px] font-semibold text-fg"
                    >
                      <option value="god">Orden: Óptimo global</option>
                      <option value="ventanas">Orden: Menos ventanas</option>
                      <option value="dias">Orden: Más días libres</option>
                      <option value="temprano">Orden: Terminar temprano</option>
                      <option value="tarde">Orden: Entrar más tarde</option>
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

                  {modo !== "manual" && (
                    <>
                      <Boton
                        ref={btnPuntajeRef}
                        variante={puntajePersonalizado ? "suave" : "secundario"}
                        tamano="sm"
                        icono={<Zap className="size-3.5" />}
                        onClick={() => setPuntajeAbierto((v) => !v)}
                        aria-haspopup="dialog"
                        aria-expanded={puntajeAbierto}
                      >
                        {puntajePersonalizado ? "Puntaje (personal)" : "Qué valoras más"}
                      </Boton>

                      <Popover
                        ancla={btnPuntajeRef}
                        abierto={puntajeAbierto}
                        onCerrar={() => setPuntajeAbierto(false)}
                        ancho={330}
                        etiqueta="Preferencias de puntaje"
                      >
                        <div className="space-y-3 p-3.5">
                          <div>
                            <p className="text-[13px] font-bold text-fg">
                              ¿Qué valoras más en tu horario?
                            </p>
                            <p className="text-[11.5px] text-fg-3">
                              Ajusta cómo ordena y puntúa el optimizador tus combinaciones.
                            </p>
                          </div>

                          {PREGUNTAS_PUNTAJE.map((item) => (
                            <div key={item.campo} className="space-y-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-[12px] font-semibold text-fg">
                                  {item.pregunta}
                                </span>
                              </div>
                              <div
                                className="grid grid-cols-3 gap-1"
                                role="group"
                                aria-label={item.pregunta}
                              >
                                {NIVELES_PRIORIDAD.map((n) => {
                                  const activo = prefPuntaje[item.campo] === n.valor;
                                  return (
                                    <button
                                      key={n.valor}
                                      type="button"
                                      aria-pressed={activo}
                                      onClick={() => actualizarPrefPuntaje(item.campo, n.valor)}
                                      className={cx(
                                        "min-h-8 rounded-lg border text-[11.5px] font-bold transition-colors",
                                        activo
                                          ? "border-accent bg-accent text-accent-fg"
                                          : "border-line bg-surface-2/60 text-fg-2 hover:border-line-strong hover:text-fg",
                                      )}
                                    >
                                      {n.etiqueta}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}

                          <div className="space-y-1">
                            <span className="text-[12px] font-semibold text-fg">
                              Día libre preferido
                            </span>
                            <div
                              className="grid grid-cols-3 gap-1"
                              role="group"
                              aria-label="Día libre preferido"
                            >
                              {(
                                [
                                  ["VI", "Viernes"],
                                  ["LU", "Lunes"],
                                  ["ninguno", "Me da igual"],
                                ] as const
                              ).map(([val, label]) => {
                                const activo = prefPuntaje.diaLibrePreferido === val;
                                return (
                                  <button
                                    key={val}
                                    type="button"
                                    aria-pressed={activo}
                                    onClick={() => actualizarPrefPuntaje("diaLibrePreferido", val)}
                                    className={cx(
                                      "min-h-8 rounded-lg border text-[11.5px] font-bold transition-colors",
                                      activo
                                        ? "border-accent bg-accent text-accent-fg"
                                        : "border-line bg-surface-2/60 text-fg-2 hover:border-line-strong hover:text-fg",
                                    )}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {puntajePersonalizado && (
                            <div className="border-t border-line pt-2.5">
                              <Boton
                                variante="fantasma"
                                tamano="sm"
                                className="w-full"
                                onClick={() =>
                                  setFiltros((f) => ({
                                    ...f,
                                    preferenciasPuntaje: preferenciasPuntajePorDefecto(),
                                  }))
                                }
                              >
                                Restablecer valores por defecto
                              </Boton>
                            </div>
                          )}
                        </div>
                      </Popover>
                    </>
                  )}

                  <Popover
                    ancla={btnFiltrosRef}
                    abierto={filtrosAbiertos}
                    onCerrar={() => setFiltrosAbiertos(false)}
                    ancho={340}
                    etiqueta="Filtros de horario"
                  >
                    <div className="max-h-[75vh] space-y-3 overflow-y-auto p-3.5">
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

                      <div>
                        <span className="label">Bloquear días completos</span>
                        <div className="mt-1 grid grid-cols-3 gap-1 sm:grid-cols-6" role="group" aria-label="Bloquear días completos">
                          {DIAS_SEMANA.map((d) => {
                            const bloq = Boolean(filtros.diasBloqueados?.includes(d.id));
                            return (
                              <button
                                key={d.id}
                                type="button"
                                aria-pressed={bloq}
                                aria-label={bloq ? `Liberar ${d.nombre}` : `Bloquear ${d.nombre}`}
                                onClick={() => toggleDiaBloqueado(d.id)}
                                className={cx(
                                  "min-h-8 rounded-lg border text-[11px] font-bold transition-colors",
                                  bloq
                                    ? "border-danger bg-danger-soft text-danger"
                                    : "border-line bg-surface-2/60 text-fg-2 hover:border-line-strong hover:text-fg",
                                )}
                              >
                                {d.corto}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="label" htmlFor="filtro-desde-bloque">
                            Desde bloque
                          </label>
                          <select
                            id="filtro-desde-bloque"
                            className="input"
                            value={filtros.desdeBloque ?? ""}
                            onChange={(e) =>
                              setFiltros((f) => ({
                                ...f,
                                desdeBloque: (e.target.value || null) as BloqueId | null,
                              }))
                            }
                          >
                            <option value="">Cualquiera</option>
                            {BLOQUES_UDP.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.id} ({b.inicio})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="label" htmlFor="filtro-hasta-bloque">
                            Hasta bloque
                          </label>
                          <select
                            id="filtro-hasta-bloque"
                            className="input"
                            value={filtros.hastaBloque ?? ""}
                            onChange={(e) =>
                              setFiltros((f) => ({
                                ...f,
                                hastaBloque: (e.target.value || null) as BloqueId | null,
                              }))
                            }
                          >
                            <option value="">Cualquiera</option>
                            {BLOQUES_UDP.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.id} ({b.fin})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="label" htmlFor="filtro-max-ventanas">
                          Máximo de ventanas
                        </label>
                        <select
                          id="filtro-max-ventanas"
                          className="input"
                          value={typeof filtros.maxVentanas === "number" ? String(filtros.maxVentanas) : ""}
                          onChange={(e) =>
                            setFiltros((f) => ({
                              ...f,
                              maxVentanas: e.target.value === "" ? null : Number(e.target.value),
                            }))
                          }
                        >
                          <option value="">Sin límite</option>
                          <option value="0">0 ventanas</option>
                          <option value="1">Hasta 1 ventana</option>
                          <option value="2">Hasta 2 ventanas</option>
                          <option value="3">Hasta 3 ventanas</option>
                          <option value="4">Hasta 4 ventanas</option>
                          <option value="6">Hasta 6 ventanas</option>
                        </select>
                      </div>

                      <div className="space-y-2.5 border-t border-line pt-2.5">
                        <Interruptor
                          checked={filtros.soloVacantesCarrera}
                          onChange={(v) => setFiltros((f) => ({ ...f, soloVacantesCarrera: v }))}
                          etiqueta="Solo vacantes de carrera"
                          descripcion="Oculta secciones duplicadas de Formación General"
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

                        <Interruptor
                          checked={Boolean(filtros.ignorarAyudantias)}
                          onChange={(v) =>
                            setFiltros((f) => ({ ...f, ignorarAyudantias: v }))
                          }
                          etiqueta="Ignorar todas las ayudantías"
                          descripcion="Excluye ayudantías de topes y ventanas"
                        />
                      </div>

                      {filtrosActivosCount > 0 && (
                        <div className="border-t border-line pt-2.5">
                          <Boton
                            variante="peligro"
                            tamano="sm"
                            className="w-full"
                            onClick={limpiarFiltrosHorarios}
                          >
                            Restablecer filtros ({filtrosActivosCount})
                          </Boton>
                        </div>
                      )}
                    </div>
                  </Popover>
                </div>

                {/* Presets rápidos (1-click, PC + móvil) */}
                <div
                  className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  role="group"
                  aria-label="Atajos rápidos de horario"
                >
                  {PRESETS_RAPIDOS_UI.map((p) => {
                    const activo = presetActivo(p.id);
                    const Icono = p.icono;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={activo}
                        title={p.descripcion}
                        onClick={() => togglePresetGod(p.id)}
                        className={cx(
                          "inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-bold transition-colors",
                          activo
                            ? "border-accent bg-accent text-accent-fg shadow-soft"
                            : "border-line-strong bg-surface text-fg-2 hover:border-accent/50 hover:text-fg",
                        )}
                      >
                        <Icono aria-hidden="true" className="size-3.5 shrink-0" />
                        <span>{p.etiqueta}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Barra prominente de Opciones guardadas (guardar y comparar en 1 clic junto a la grilla) */}
                {modo !== "simular" && (seccionesActivas.length > 0 || favoritos.length > 0) && (
                  <div className="rounded-2xl border border-line bg-surface-2/50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Bookmark aria-hidden="true" className="size-4 text-accent" />
                        <span className="text-[12.5px] font-bold text-fg">
                          Opciones guardadas
                        </span>
                        <span className="rounded-full bg-surface px-1.5 py-0.5 font-mono text-[11px] font-bold text-fg-2 tabular">
                          {favoritos.length}
                        </span>
                      </div>

                      {seccionesActivas.length > 0 && (
                        esFavoritoActual ? (
                          <Insignia tono="ok" icono={<Check className="size-3.5" />}>
                            Opción actual guardada
                          </Insignia>
                        ) : (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              guardarOpcion();
                            }}
                            className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1.5 sm:flex-initial"
                          >
                            <input
                              type="text"
                              value={nombreOpcion}
                              onChange={(e) => setNombreOpcion(e.target.value)}
                              placeholder={`Nombre (ej. Opción ${favoritos.length + 1}, Sin viernes)`}
                              aria-label="Nombre para guardar esta opción de horario"
                              className="input min-w-0 flex-1 py-1 text-[12px] sm:w-56 sm:flex-initial"
                            />
                            <Boton
                              type="submit"
                              variante="primario"
                              tamano="sm"
                              icono={<BookmarkPlus className="size-3.5" />}
                            >
                              Guardar opción
                            </Boton>
                          </form>
                        )
                      )}
                    </div>

                    {favoritos.length > 0 ? (
                      <div
                        className="mt-2.5 flex flex-wrap items-center gap-1.5"
                        role="list"
                        aria-label="Opciones de horario guardadas"
                      >
                        {favoritos.map((fav) => {
                          const activa = fav.id === idActual;
                          const detalle = fav.resumen
                            ? `${fav.resumen.ventanas}v · ${fav.resumen.diasConClases}d · ${fav.resumen.puntajeGod}pts`
                            : `${fav.paquetes.length} sec.`;
                          return (
                            <div
                              key={fav.id}
                              role="listitem"
                              className={cx(
                                "inline-flex max-w-full items-center gap-1 rounded-full border pl-3 pr-1 py-1 text-[12px] transition-colors",
                                activa
                                  ? "border-accent bg-accent-soft text-accent"
                                  : "border-line-strong bg-surface text-fg hover:border-accent/50",
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => cargarFavorito(fav)}
                                aria-current={activa ? "true" : undefined}
                                title={`Cargar opción "${fav.nombre}" para comparar`}
                                className="flex min-w-0 items-center gap-1.5 text-left"
                              >
                                <span className="truncate font-bold">{fav.nombre}</span>
                                <span
                                  className={cx(
                                    "shrink-0 font-mono text-[10.5px] tabular",
                                    activa ? "text-accent/85" : "text-fg-3",
                                  )}
                                >
                                  {detalle}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setFavoritos((prev) => prev.filter((f) => f.id !== fav.id))
                                }
                                aria-label={`Eliminar opción ${fav.nombre}`}
                                className="grid size-6 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-danger-soft hover:text-danger"
                              >
                                <X aria-hidden="true" className="size-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mt-1.5 text-[11.5px] text-fg-3">
                        Guarda combinaciones con nombre para compararlas en 1 clic junto a la grilla.
                      </p>
                    )}
                  </div>
                )}

                {/* Resumen de filtros activos (removibles en 1 clic) */}
                {filtrosActivosCount > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                    {(filtros.diasBloqueados ?? []).map((dia) => (
                      <button
                        key={`dia-${dia}`}
                        type="button"
                        onClick={() => toggleDiaBloqueado(dia)}
                        className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-2 px-2.5 py-0.5 font-semibold text-fg-2 hover:text-fg"
                      >
                        <span>Sin {DIAS_SEMANA.find((d) => d.id === dia)?.nombre ?? dia}</span>
                        <X aria-hidden="true" className="size-3" />
                      </button>
                    ))}
                    {filtros.desdeBloque && (
                      <button
                        type="button"
                        onClick={() => setFiltros((f) => ({ ...f, desdeBloque: null }))}
                        className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-2 px-2.5 py-0.5 font-semibold text-fg-2 hover:text-fg"
                      >
                        <span>Desde bloque {filtros.desdeBloque}</span>
                        <X aria-hidden="true" className="size-3" />
                      </button>
                    )}
                    {filtros.hastaBloque && (
                      <button
                        type="button"
                        onClick={() => setFiltros((f) => ({ ...f, hastaBloque: null }))}
                        className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-2 px-2.5 py-0.5 font-semibold text-fg-2 hover:text-fg"
                      >
                        <span>Hasta bloque {filtros.hastaBloque}</span>
                        <X aria-hidden="true" className="size-3" />
                      </button>
                    )}
                    {typeof filtros.maxVentanas === "number" && (
                      <button
                        type="button"
                        onClick={() => setFiltros((f) => ({ ...f, maxVentanas: null }))}
                        className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-2 px-2.5 py-0.5 font-semibold text-fg-2 hover:text-fg"
                      >
                        <span>Máx. {filtros.maxVentanas} vent.</span>
                        <X aria-hidden="true" className="size-3" />
                      </button>
                    )}
                    {filtros.ignorarAyudantias && (
                      <button
                        type="button"
                        onClick={() => setFiltros((f) => ({ ...f, ignorarAyudantias: false }))}
                        className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-2 px-2.5 py-0.5 font-semibold text-fg-2 hover:text-fg"
                      >
                        <span>Sin ayudantías</span>
                        <X aria-hidden="true" className="size-3" />
                      </button>
                    )}
                    {(filtros.ignorarAyudantiasRamos ?? []).map((cod) => (
                      <button
                        key={`ayud-${cod}`}
                        type="button"
                        onClick={() => toggleIgnorarAyudantiaRamo(cod)}
                        className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-2 px-2.5 py-0.5 font-semibold text-fg-2 hover:text-fg"
                      >
                        <span>Sin ayud. {cod}</span>
                        <X aria-hidden="true" className="size-3" />
                      </button>
                    ))}
                    {filtros.soloConVacantes && (
                      <button
                        type="button"
                        onClick={() => setFiltros((f) => ({ ...f, soloConVacantes: false }))}
                        className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-2 px-2.5 py-0.5 font-semibold text-fg-2 hover:text-fg"
                      >
                        <span>Vacantes &gt; 0</span>
                        <X aria-hidden="true" className="size-3" />
                      </button>
                    )}
                    {filtros.bloquesBloqueados.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFiltros((f) => ({ ...f, bloquesBloqueados: [] }))}
                        className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-2 px-2.5 py-0.5 font-semibold text-fg-2 hover:text-fg"
                      >
                        <span>{filtros.bloquesBloqueados.length} bloques manuales</span>
                        <X aria-hidden="true" className="size-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={limpiarFiltrosHorarios}
                      className="ml-auto text-[11.5px] font-semibold text-accent hover:underline"
                    >
                      Limpiar filtros
                    </button>
                  </div>
                )}

                {/* Métricas del horario activo */}
                {modo !== "simular" && seccionesActivas.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                    <Insignia
                      tono={
                        metricasActivas.puntajeGod >= 70
                          ? "ok"
                          : metricasActivas.puntajeGod >= 45
                            ? "acento"
                            : "warn"
                      }
                      icono={<Zap className="size-3.5" />}
                    >
                      Puntaje {metricasActivas.puntajeGod}/100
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
                    {topesAyudantia.length > 0 && (
                      <Insignia tono="warn" icono={<AlertTriangle className="size-3.5" />}>
                        {topesAyudantia.length}{" "}
                        {topesAyudantia.length === 1 ? "tope en ayudantía" : "topes en ayudantía"}
                      </Insignia>
                    )}
                    {modo === "auto" && resultadoAuto.horarios.length > 1 && (
                      <span className="ml-auto hidden items-center gap-1 text-[11.5px] text-fg-3 sm:inline-flex">
                        <ArrowLeft className="size-3" />
                        <ArrowRight className="size-3" /> para explorar
                      </span>
                    )}
                  </div>
                )}

                {/* Alerta de topes permitidos en Modo Ayudante */}
                {modo !== "simular" && topesAyudantia.length > 0 && (
                  <div role="status" aria-live="polite">
                    <Aviso tono="warn" icono={<AlertTriangle className="size-4" />}>
                      <div className="space-y-1">
                        <p className="font-bold">
                          {topesAyudantia.length === 1
                            ? "Tope en ayudantía detectado (permitido para casos especiales)"
                            : `${topesAyudantia.length} topes en ayudantía detectados (permitidos para casos especiales)`}
                        </p>
                        <ul className="list-disc space-y-0.5 pl-4 text-[12px]">
                          {topesAyudantia.map((t, idx) => (
                            <li key={`${t.ayudantia.paquete}-${t.con.paquete}-${t.dia}-${t.bloque}-${idx}`}>
                              Tope en ayudantía: {t.mensaje}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </Aviso>
                  </div>
                )}

                {/* Estados vacíos / diagnóstico de conflictos */}
                {codigosActivos.length === 0 ? (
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
                            : resultadoAuto.parEnConflicto
                              ? `Conflicto directo entre ${resultadoAuto.parEnConflicto[0]} y ${resultadoAuto.parEnConflicto[1]} con los filtros actuales.`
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
                          {((filtros.diasBloqueados?.length ?? 0) > 0 || filtros.desdeBloque || filtros.hastaBloque) && (
                            <Boton
                              variante="secundario"
                              tamano="sm"
                              onClick={() =>
                                setFiltros((f) => ({
                                  ...f,
                                  diasBloqueados: [],
                                  desdeBloque: null,
                                  hastaBloque: null,
                                }))
                              }
                            >
                              Quitar restricciones de días/rango
                            </Boton>
                          )}
                          {typeof filtros.maxVentanas === "number" && (
                            <Boton
                              variante="secundario"
                              tamano="sm"
                              onClick={() =>
                                setFiltros((f) => ({ ...f, maxVentanas: null }))
                              }
                            >
                              Quitar límite de ventanas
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
                          {!filtros.ignorarAyudantias && (
                            <Boton
                              variante="secundario"
                              tamano="sm"
                              onClick={() =>
                                setFiltros((f) => ({ ...f, ignorarAyudantias: true }))
                              }
                            >
                              Ignorar ayudantías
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

                {/* Grilla semanal (PC) / por día (móvil) o Simulador de toma */}
                {codigosActivos.length > 0 &&
                  (modo === "simular" ? (
                    <SimularToma
                      ramosSeleccionados={ramosSeleccionados}
                      codigosOrden={codigosActivos}
                      filtros={filtros}
                      periodo={oferta.periodo}
                      onAplicarHorario={(sel) => {
                        setSeleccionManual(sel);
                        setModo("manual");
                        toast("Horario simulado aplicado");
                      }}
                      onToggleIgnorarAyudantiaRamo={toggleIgnorarAyudantiaRamo}
                    />
                  ) : (
                    <GrillaHorario
                      secciones={seccionesActivas}
                      codigosOrden={codigosActivos}
                      bloquesBloqueados={bloquesEfectivos}
                      onToggleBloqueo={toggleBloqueo}
                      previewSeccion={previewSeccion}
                      ignorarAyudantiaOpcional={filtros.ignorarAyudantiaOpcional}
                      ignorarAyudantias={Boolean(filtros.ignorarAyudantias)}
                      ignorarAyudantiasRamos={filtros.ignorarAyudantiasRamos}
                      onClickRamo={(cod) => {
                        setRamoExpandido(cod);
                        setPestanaMovil("ramos");
                      }}
                    />
                  ))}
              </section>
            </div>

            {/* Panel de resumen de paquetes */}
            <div className={cx(pestanaMovil === "paquetes" ? "block" : "hidden lg:block")}>
              <PanelResumen
                secciones={seccionesActivas}
                codigosOrden={codigosActivos}
                infoPorCodigo={infoPorCodigo}
                periodo={oferta.periodo}
                carrera={ctx.cur.malla.carrera}
                horariosAuto={modo === "auto" ? resultadoAuto.horarios : undefined}
                indiceAuto={indiceSeguro}
                onCambiarIndiceAuto={setIndiceAuto}
                esFavoritoActual={esFavoritoActual}
                onToggleFavorito={toggleFavorito}
                onLlevarANotas={llevarANotas}
                topesAyudantia={topesAyudantia}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
