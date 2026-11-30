import { aprobadosSet, idsReprobandoCurso, ramosSemestreActual, reprobacionesPorRamo, type Ctx } from "./academic";
import { cumpleRequisitos, evaluarReglaPractica, profundidades, type Curriculum } from "./curriculum";
import { nombreRamo } from "./academic";
import type { PlanGuardado, TipoSemestrePlan } from "./state";
import type { Ramo } from "./types";

export interface SemestrePlan {
  numero: number;
  tipo: TipoSemestrePlan;
  ramos: Ramo[];
  /** Créditos que ocupan el tope (la práctica en sobrecupo no cuenta). */
  creditos: number;
}

interface Intercambio {
  ramo1: string;
  sem1: number;
  ramo2: string;
  sem2: number;
}

export interface Plan {
  etiqueta: string;
  descripcion: string;
  maxRamos: number;
  semestres: SemestrePlan[];
  semestresRestantes: number;
  creditosPorSemestre: number;
  creditosMaximos: number;
  intercambios: Intercambio[];
}

export interface AuditoriaPlanGuardado {
  valido: boolean;
  semestreDesactualizado: boolean;
  /** Ramos pendientes (incluidos los que hoy vas reprobando) que no aparecen en el plan guardado. */
  faltantes: string[];
  /** Ramos programados en el plan guardado cuyos requisitos ya no se cumplen a tiempo. */
  bloqueados: { id: string; semestre: number; faltan: string[] }[];
  /** Ramos que siguen en semestres futuros del plan guardado pero ya están aprobados. */
  yaAprobados: string[];
}

export interface ImpactoRamoCurso {
  id: string;
  /** Ramos pendientes que exigen directamente este ramo (o por regla de práctica). */
  bloqueaDirectos: string[];
  /** Cantidad total de ramos pendientes que dependen directa o indirectamente de este ramo. */
  pesoCadena: number;
  /** Si este ramo se proyecta reprobado: cuántos semestres ahorras si logras salvar solo este ramo. */
  semestresQueAhorraSalvarlo: number;
  /** Si este ramo se proyecta aprobado: cuántos semestres suma a tu carrera llegar a reprobarlo. */
  semestresQueSumaReprobarlo: number;
}

export interface ResumenImpactoCurso {
  ultimoTodoAprobado: number | null;
  semestresTodoAprobado: number;
  ultimoActual: number | null;
  semestresActual: number;
  /** Semestres extra respecto a aprobar todo lo que cursas hoy (0 = tu malla absorbe la reprobación). */
  atrasoSemestres: number;
  /** Prácticas en curso que también caen reprobadas por reprobar su ramo adeudado en paralelo. */
  practicasArrastradas: { practica: string; por: string[] }[];
  porRamo: Record<string, ImpactoRamoCurso>;
}

type Estrategia = "semestre" | "desbloqueo" | "equilibrado";
type Flex = "flex_last" | "flex_first" | "ingles_first";
type Curva = "pareja" | "equilibrada" | "creciente" | "decreciente" | "recuperacion";

const esFlexible = (r: Ramo) => r.tipo === "CFG" || r.tipo === "TIN";
const esIngles = (cur: Curriculum, r: Ramo) => (cur.malla.nivelesIngles ?? []).includes(r.id);

export const esPracticaSobrecupo = (ctx: Ctx, r: Ramo) => !!r.reglaPractica && ctx.st.modoPractica === "sobrecupo";

function creditosCarga(ctx: Ctx, lista: Ramo[]): number {
  return lista.reduce((s, r) => s + (esPracticaSobrecupo(ctx, r) ? 0 : r.creditos), 0);
}

export function creditosSobrecupo(ctx: Ctx, lista: Ramo[]): number {
  return lista.reduce((s, r) => s + (esPracticaSobrecupo(ctx, r) ? r.creditos : 0), 0);
}

export function maxCreditos(ctx: Ctx): number {
  return Math.min(ctx.st.maxCreditos ?? ctx.cur.maxCreditosSemestre, ctx.cur.maxCreditosSemestre);
}

// ── Ramos en curso y su efecto en la planificación ──

/**
 * Prácticas que estás cursando ahora y que caerían reprobadas porque su ramo adeudado
 * en paralelo está entre los reprobados del semestre actual.
 */
export function practicasArrastradasCurso(ctx: Ctx, reprobadosOverride?: ReadonlySet<string>): { practica: string; por: string[] }[] {
  const apr = aprobadosSet(ctx);
  const base = reprobadosOverride ?? idsReprobandoCurso(ctx);
  const cursandoSet = new Set(ctx.st.cursando);
  const reprobados = new Set([...base].filter((id) => cursandoSet.has(id) && !apr.has(id)));
  const out: { practica: string; por: string[] }[] = [];
  for (const id of ctx.st.cursando) {
    if (apr.has(id) || reprobados.has(id)) continue;
    const r = ctx.cur.map[id];
    if (!r?.reglaPractica) continue;
    const por = r.reqPractica.filter((reqId) => !apr.has(reqId) && reprobados.has(reqId));
    if (por.length > 0) out.push({ practica: id, por });
  }
  return out;
}

/** Conjunto efectivo de ramos en curso que no se darán por aprobados al cerrar este semestre. */
export function reprobadosEfectivosCurso(ctx: Ctx, reprobadosOverride?: ReadonlySet<string>): Set<string> {
  const apr = aprobadosSet(ctx);
  const base = reprobadosOverride ?? idsReprobandoCurso(ctx);
  const cursandoSet = new Set(ctx.st.cursando);
  const out = new Set([...base].filter((id) => cursandoSet.has(id) && !apr.has(id)));
  practicasArrastradasCurso(ctx, out).forEach(({ practica }) => out.add(practica));
  return out;
}

/** Ramos en curso que sí cuentan como completados para desbloquear el próximo semestre. */
export function cursandoQueAprueban(ctx: Ctx, reprobadosOverride?: ReadonlySet<string>): Set<string> {
  const apr = aprobadosSet(ctx);
  const rep = reprobadosEfectivosCurso(ctx, reprobadosOverride);
  return new Set(ctx.st.cursando.filter((id) => !apr.has(id) && !rep.has(id)));
}

/** Cantidad de reprobaciones acumuladas que tendrá cada ramo al terminar el semestre actual. */
export function intentosFallidosProyectados(ctx: Ctx, reprobadosOverride?: ReadonlySet<string>): Record<string, number> {
  const previas = reprobacionesPorRamo(ctx);
  const rep = reprobadosEfectivosCurso(ctx, reprobadosOverride);
  const out: Record<string, number> = { ...previas };
  rep.forEach((id) => {
    out[id] = (out[id] ?? 0) + 1;
  });
  return out;
}

/** Lo que se cursa en paralelo: una práctica arrastra el ramo adeudado. */
function ramosEnParalelo(ramo: Ramo, completados: Set<string>): string[] {
  return ramo.reglaPractica ? evaluarReglaPractica(ramo, completados).deuda : [];
}

export function idsPendientes(ctx: Ctx, reprobadosOverride?: ReadonlySet<string>): Set<string> {
  const apr = aprobadosSet(ctx);
  const apruebanAhora = cursandoQueAprueban(ctx, reprobadosOverride);
  return new Set(
    ctx.cur.ramos
      .filter((r) => !apr.has(r.id) && !apruebanAhora.has(r.id))
      .map((r) => r.id),
  );
}

/**
 * Arma un plan semestre a semestre (algoritmo voraz con ramos críticos y repeticiones primero).
 * El objetivo es el mínimo de semestres posible: el mayor entre lo que exigen
 * los créditos, el tope de ramos y la cadena de prerrequisitos más larga.
 */
function generarPlan(
  ctx: Ctx,
  maxCred: number,
  maxRamos: number,
  estrategia: Estrategia,
  flex: Flex,
  curva: Curva = "pareja",
  reprobadosOverride?: ReadonlySet<string>,
): SemestrePlan[] {
  const { cur, st } = ctx;
  const map = cur.map;
  const semestres: SemestrePlan[] = [];
  let numSem = st.semestreActual + 1;
  const modo = st.modoPractica;
  const pendientes = idsPendientes(ctx, reprobadosOverride);
  const fallos = intentosFallidosProyectados(ctx, reprobadosOverride);
  const repCurso = reprobadosEfectivosCurso(ctx, reprobadosOverride);

  const actuales = ramosSemestreActual(ctx);
  if (actuales.length > 0) semestres.push({ numero: st.semestreActual, ramos: actuales, creditos: creditosCarga(ctx, actuales), tipo: "cursando" });
  // Si aún no inscribes ramos este semestre, el plan parte desde el semestre actual.
  else numSem = st.semestreActual;

  const completados = new Set([...aprobadosSet(ctx), ...cursandoQueAprueban(ctx, reprobadosOverride)]);

  if (modo === "quitar") {
    [...pendientes].forEach((id) => {
      if (!map[id]?.reglaPractica) return;
      pendientes.delete(id);
      completados.add(id);
    });
  }
  const practicasVerano = new Set(modo === "verano" ? [...pendientes].filter((id) => map[id]?.reglaPractica) : []);
  let prioridadDeuda = new Set<string>();

  const ubicarPracticasVerano = (numeroPrevio: number) => {
    practicasVerano.forEach((id) => {
      if (!pendientes.has(id)) return;
      const ramo = map[id];
      const ev = evaluarReglaPractica(ramo, completados);
      if (!ev.ok || ev.deuda.some((d) => practicasVerano.has(d))) return;
      semestres.push({ numero: numeroPrevio, ramos: [ramo], creditos: ramo.creditos, tipo: "verano" });
      pendientes.delete(id);
      completados.add(id);
      ev.deuda.forEach((d) => prioridadDeuda.add(d));
    });
  };
  ubicarPracticasVerano(st.semestreActual);

  const profundidad = profundidades(cur, pendientes);
  let credPend = 0;
  pendientes.forEach((id) => {
    const r = map[id];
    if (!practicasVerano.has(id) && !esPracticaSobrecupo(ctx, r)) credPend += r.creditos;
  });

  const minPorCreditos = Math.ceil(credPend / maxCred);
  const minPorRamos = Math.ceil((pendientes.size - practicasVerano.size) / maxRamos);
  let minPorCadena = 0;
  pendientes.forEach((id) => (minPorCadena = Math.max(minPorCadena, profundidad[id] || 1)));
  const objetivo = Math.max(1, minPorCreditos, minPorRamos, minPorCadena);

  let creados = 0;
  let iter = 0;
  const conCarga = (lista: Ramo[]) => lista.filter((r) => creditosCarga(ctx, [r]) > 0).length;

  while (pendientes.size > 0 && iter < 40) {
    if ([...pendientes].every((id) => practicasVerano.has(id))) break;
    iter++;
    const restantes = Math.max(1, objetivo - creados);
    const esPrimerSemestreRecuperacion = curva === "recuperacion" && creados === 0;
    const topeRamosSem = esPrimerSemestreRecuperacion ? Math.max(2, maxRamos - 1) : maxRamos;
    const topeCredDuro = esPrimerSemestreRecuperacion ? Math.max(15, Math.min(maxCred, Math.max(24, maxCred - 10))) : maxCred;

    let objetivoCred = topeCredDuro;
    if (esPrimerSemestreRecuperacion) {
      objetivoCred = topeCredDuro;
    } else if (curva === "equilibrada" || curva === "recuperacion") {
      // Busca repartir de forma pareja (+3 cr de holgura para no cortar ramos de 6-7 cr).
      objetivoCred = Math.min(topeCredDuro, Math.max(12, Math.ceil((credPend / restantes + 3) / 5) * 5));
    } else if (curva !== "pareja" && objetivo > 1) {
      const avance = creados / (objetivo - 1);
      const factor = curva === "creciente" ? 0.65 + 0.35 * avance : 1 - 0.35 * avance;
      objetivoCred = Math.min(topeCredDuro, Math.round((objetivoCred * factor) / 5) * 5);
    }
    if (!esPrimerSemestreRecuperacion) {
      // Piso: aliviar la carga nunca puede sumar un semestre que no era necesario.
      objetivoCred = Math.max(objetivoCred, Math.min(topeCredDuro, Math.ceil(credPend / restantes / 5) * 5));
    }

    const disponibles: Ramo[] = [];
    pendientes.forEach((id) => {
      const r = map[id];
      if (!r || practicasVerano.has(id)) return;
      if (!r.req.every((x) => completados.has(x))) return;
      if (!evaluarReglaPractica(r, completados).ok) return;
      const paralelosOk = ramosEnParalelo(r, completados).every((cid) => {
        if (completados.has(cid)) return true;
        const co = map[cid];
        return !!co && pendientes.has(cid) && co.req.every((x) => completados.has(x));
      });
      if (paralelosOk) disponibles.push(r);
    });

    if (disponibles.length === 0) {
      numSem++;
      continue;
    }

    const esCritico = (r: Ramo) => prioridadDeuda.has(r.id) || (profundidad[r.id] || 1) >= restantes;
    const esRepeticion = (r: Ramo) => (fallos[r.id] ?? 0) > 0 || repCurso.has(r.id);
    const criticos = disponibles.filter(esCritico);
    const repetidos = disponibles.filter((r) => !esCritico(r) && esRepeticion(r));
    const resto = disponibles.filter((r) => !esCritico(r) && !esRepeticion(r));
    criticos.sort(
      (a, b) =>
        (prioridadDeuda.has(b.id) ? 1 : 0) - (prioridadDeuda.has(a.id) ? 1 : 0) ||
        (fallos[b.id] ?? 0) - (fallos[a.id] ?? 0) ||
        (profundidad[b.id] || 0) - (profundidad[a.id] || 0) ||
        (cur.peso[b.id] || 0) - (cur.peso[a.id] || 0),
    );
    repetidos.sort(
      (a, b) =>
        (fallos[b.id] ?? 0) - (fallos[a.id] ?? 0) ||
        (repCurso.has(b.id) ? 1 : 0) - (repCurso.has(a.id) ? 1 : 0) ||
        (profundidad[b.id] || 0) - (profundidad[a.id] || 0) ||
        (cur.peso[b.id] || 0) - (cur.peso[a.id] || 0) ||
        a.semestre - b.semestre,
    );
    ordenarPorEstrategia(cur, resto, estrategia, flex);

    const semRamos: Ramo[] = [];
    const idsSem = new Set<string>();
    let credSem = 0;

    const bloqueConParalelos = (ramo: Ramo): Ramo[] | null => {
      const bloque: Ramo[] = [];
      const visitados = new Set<string>();
      const agregar = (c: Ramo): boolean => {
        if (completados.has(c.id) || idsSem.has(c.id) || visitados.has(c.id)) return true;
        visitados.add(c.id);
        if (!pendientes.has(c.id)) return false;
        if (!c.req.every((x) => completados.has(x))) return false;
        if (!evaluarReglaPractica(c, completados).ok) return false;
        bloque.push(c);
        return ramosEnParalelo(c, completados).every((cid) => completados.has(cid) || idsSem.has(cid) || (!!map[cid] && agregar(map[cid])));
      };
      return agregar(ramo) ? bloque : null;
    };

    const intentarAgregar = (ramo: Ramo, limite: number): boolean => {
      if (idsSem.has(ramo.id)) return true;
      const bloque = bloqueConParalelos(ramo);
      if (!bloque) return false;
      const nuevos = bloque.filter((c) => !idsSem.has(c.id));
      if (conCarga(semRamos) + conCarga(nuevos) > topeRamosSem) return false;
      const cr = creditosCarga(ctx, nuevos);
      if (credSem + cr > limite) return false;
      nuevos.forEach((c) => {
        semRamos.push(c);
        idsSem.add(c.id);
        credSem += creditosCarga(ctx, [c]);
      });
      return true;
    };

    const lleno = (r: Ramo) => conCarga(semRamos) >= topeRamosSem && creditosCarga(ctx, [r]) > 0;
    if (esPrimerSemestreRecuperacion) {
      // En recuperación segura, primero aseguramos las repeticiones urgentes y luego los críticos que quepan.
      for (const r of repetidos) if (!lleno(r)) intentarAgregar(r, topeCredDuro);
      for (const r of criticos) if (!lleno(r)) intentarAgregar(r, topeCredDuro);
    } else {
      for (const r of criticos) if (!lleno(r)) intentarAgregar(r, topeCredDuro);
      for (const r of repetidos) if (!lleno(r)) intentarAgregar(r, objetivoCred);
    }
    for (const r of resto) if (!lleno(r)) intentarAgregar(r, objetivoCred);
    if (semRamos.length === 0) for (const r of [...criticos, ...repetidos, ...resto]) if (intentarAgregar(r, maxCred)) break;
    if (semRamos.length === 0) {
      numSem++;
      continue;
    }

    semestres.push({ numero: numSem, ramos: semRamos, creditos: credSem, tipo: "futuro" });
    semRamos.forEach((r) => {
      pendientes.delete(r.id);
      completados.add(r.id);
      credPend -= creditosCarga(ctx, [r]);
    });
    prioridadDeuda = new Set([...prioridadDeuda].filter((id) => pendientes.has(id)));
    ubicarPracticasVerano(numSem);
    creados++;
    numSem++;
  }

  if (pendientes.size > 0) {
    const resto = [...pendientes].map((id) => map[id]).filter(Boolean);
    if (resto.length) semestres.push({ numero: numSem, ramos: resto, creditos: resto.reduce((s, r) => s + r.creditos, 0), tipo: "overflow" });
  }
  return semestres;
}

function ordenarPorEstrategia(cur: Curriculum, lista: Ramo[], est: Estrategia, flex: Flex) {
  const peso = cur.peso;
  lista.sort((a, b) => {
    if (est === "desbloqueo") {
      const d = (peso[b.id] || 0) - (peso[a.id] || 0);
      if (d) return d;
    } else if (est === "semestre") {
      if (a.semestre !== b.semestre) return a.semestre - b.semestre;
    } else {
      const sa = (peso[a.id] || 0) * 2 + (cur.semestresObjetivo - a.semestre);
      const sb = (peso[b.id] || 0) * 2 + (cur.semestresObjetivo - b.semestre);
      if (sa !== sb) return sb - sa;
    }
    if (flex === "flex_last" || flex === "flex_first") {
      const ta = esFlexible(a) ? 1 : 0;
      const tb = esFlexible(b) ? 1 : 0;
      if (ta !== tb) return flex === "flex_last" ? ta - tb : tb - ta;
    } else {
      const ta = esIngles(cur, a) ? 0 : 1;
      const tb = esIngles(cur, b) ? 0 : 1;
      if (ta !== tb) return ta - tb;
    }
    if (a.semestre !== b.semestre) return a.semestre - b.semestre;
    return (peso[b.id] || 0) - (peso[a.id] || 0);
  });
}

interface ConfigPlan {
  est: Estrategia;
  flex: Flex;
  curva: Curva;
  menosRamos?: boolean;
  soloConRepeticion?: boolean;
  permiteUnSemestreMas?: boolean;
  etiqueta: string;
  descripcion: string;
}

const CONFIGS: ConfigPlan[] = [
  { est: "desbloqueo", flex: "flex_last", curva: "equilibrada", etiqueta: "Carga equilibrada", descripcion: "Reparte los créditos de forma pareja y abre antes los ramos de los que dependen más cursos." },
  { est: "semestre", flex: "flex_last", curva: "pareja", etiqueta: "Sigue el orden de la malla", descripcion: "Toma los ramos en el orden oficial, llenando cada semestre." },
  { est: "desbloqueo", flex: "flex_last", curva: "pareja", etiqueta: "Prioriza desbloquear ramos", descripcion: "Adelanta al máximo los ramos que desbloquean otros cursos." },
  { est: "semestre", flex: "flex_first", curva: "creciente", etiqueta: "Empieza liviano", descripcion: "Carga menor al principio y mayor al final." },
  { est: "equilibrado", flex: "flex_last", curva: "decreciente", etiqueta: "Empieza fuerte", descripcion: "Carga mayor al principio para terminar más relajado." },
  { est: "semestre", flex: "ingles_first", curva: "pareja", etiqueta: "Adelanta inglés", descripcion: "Los niveles de inglés van lo antes posible." },
  { est: "desbloqueo", flex: "flex_last", curva: "recuperacion", soloConRepeticion: true, permiteUnSemestreMas: true, etiqueta: "Recuperación segura", descripcion: "Baja la carga del próximo semestre para asegurar los ramos que estás repitiendo." },
  { est: "desbloqueo", flex: "flex_last", curva: "equilibrada", menosRamos: true, permiteUnSemestreMas: true, etiqueta: "Menos ramos por semestre", descripcion: "Un ramo menos por semestre para llevar un ritmo más holgado." },
];

function resumirPlan(
  ctx: Ctx,
  plan: Omit<Plan, "semestresRestantes" | "creditosPorSemestre" | "creditosMaximos" | "intercambios">,
  conIntercambios = true,
  reprobadosOverride?: ReadonlySet<string>,
): Plan {
  const semestres = plan.semestres.filter((s) => s.ramos.length > 0);
  semestres.forEach((s) => {
    s.creditos = s.tipo === "verano" ? s.ramos.reduce((t, r) => t + r.creditos, 0) : creditosCarga(ctx, s.ramos);
  });
  const futuros = semestres.filter((s) => s.tipo === "futuro");
  const tot = futuros.reduce((t, s) => t + s.creditos, 0);
  const completo: Plan = {
    ...plan,
    semestres,
    semestresRestantes: futuros.length,
    creditosPorSemestre: futuros.length ? Math.round(tot / futuros.length) : 0,
    creditosMaximos: futuros.reduce((m, s) => Math.max(m, s.creditos), 0),
    intercambios: [],
  };
  if (conIntercambios) completo.intercambios = calcularIntercambios(ctx, completo, reprobadosOverride);
  return completo;
}

/**
 * Varias estrategias: el plan sugerido siempre termina en el mínimo de semestres y menor varianza;
 * además incluye opciones de recuperación o menor carga aunque sumen 1 semestre si alivian de verdad.
 */
export function generarPlanes(ctx: Ctx, reprobadosOverride?: ReadonlySet<string>): Plan[] {
  const pendientes = idsPendientes(ctx, reprobadosOverride);
  if (pendientes.size === 0) return [];
  const mc = maxCreditos(ctx);
  const creditos = [...pendientes].map((id) => ctx.cur.map[id]?.creditos ?? 0).filter((c) => c > 0);
  const tipico = creditos.length ? Math.min(...creditos) : 10;
  const mrMax = Math.max(3, Math.floor(mc / tipico));
  const fallos = intentosFallidosProyectados(ctx, reprobadosOverride);
  const hayRepeticiones = [...pendientes].some((id) => (fallos[id] ?? 0) > 0);

  const candidatos = CONFIGS.filter((cfg) => !cfg.soloConRepeticion || hayRepeticiones).map((cfg) => {
    const mr = cfg.menosRamos ? Math.max(3, mrMax - 1) : mrMax;
    const plan = resumirPlan(
      ctx,
      {
        etiqueta: cfg.etiqueta,
        descripcion: cfg.descripcion,
        maxRamos: mr,
        semestres: generarPlan(ctx, mc, mr, cfg.est, cfg.flex, cfg.curva, reprobadosOverride),
      },
      false,
      reprobadosOverride,
    );
    return { cfg, plan };
  });

  const varianza = (p: Plan) => {
    const f = p.semestres.filter((s) => s.tipo === "futuro");
    if (!f.length) return 0;
    const avg = f.reduce((s, x) => s + x.creditos, 0) / f.length;
    return f.reduce((s, x) => s + (x.creditos - avg) ** 2, 0) / f.length;
  };
  const overflow = (p: Plan) => (p.semestres.some((s) => s.tipo === "overflow") ? 1 : 0);
  candidatos.sort((a, b) => overflow(a.plan) - overflow(b.plan) || a.plan.semestresRestantes - b.plan.semestresRestantes || varianza(a.plan) - varianza(b.plan));

  const mejorOverflow = overflow(candidatos[0].plan);
  const mejor = candidatos[0].plan.semestresRestantes;
  const unicos: Plan[] = [];
  candidatos
    .filter(({ plan }) => overflow(plan) === mejorOverflow && plan.semestresRestantes === mejor)
    .forEach(({ plan }) => !unicos.some((u) => planesEquivalentes(u, plan)) && unicos.push(plan));

  // Si una opción de menor carga suma solo 1 semestre pero alivia de verdad el próximo semestre o el tope, ofrécela al final.
  const credProximo = (p: Plan) => p.semestres.find((s) => s.tipo === "futuro")?.creditos ?? 0;
  const minProximoOptimo = Math.min(...unicos.map(credProximo));
  const minMaxOptimo = Math.min(...unicos.map((p) => p.creditosMaximos));
  candidatos
    .filter(
      ({ cfg, plan }) =>
        cfg.permiteUnSemestreMas &&
        overflow(plan) === mejorOverflow &&
        plan.semestresRestantes === mejor + 1 &&
        (credProximo(plan) <= minProximoOptimo - 5 || plan.creditosMaximos <= minMaxOptimo - 5),
    )
    .forEach(({ plan }) => {
      const etiquetado = { ...plan, etiqueta: `${plan.etiqueta} (+1 semestre)` };
      if (!unicos.some((u) => planesEquivalentes(u, etiquetado))) unicos.push(etiquetado);
    });

  // Los intercambios son lo más caro: solo hacen falta en los planes que se muestran.
  return unicos.map((p) => ({ ...p, intercambios: calcularIntercambios(ctx, p, reprobadosOverride) }));
}

/** Equivalentes si casi todos los ramos caen en el mismo semestre (≤2 ramos u 8% de diferencia). */
function planesEquivalentes(a: Plan, b: Plan): boolean {
  const fa = a.semestres.filter((s) => s.tipo === "futuro");
  const fb = b.semestres.filter((s) => s.tipo === "futuro");
  if (fa.length !== fb.length) return false;
  const semA: Record<string, number> = {};
  const semB: Record<string, number> = {};
  fa.forEach((s) => s.ramos.forEach((r) => (semA[r.id] = s.numero)));
  fb.forEach((s) => s.ramos.forEach((r) => (semB[r.id] = s.numero)));
  const ids = Object.keys(semA);
  if (ids.length !== Object.keys(semB).length) return false;
  const distintos = ids.filter((id) => semA[id] !== semB[id]).length;
  return distintos <= Math.max(2, Math.round(ids.length * 0.08));
}

// ── Análisis de impacto de los ramos en curso ──

export function analizarImpactoCurso(ctx: Ctx, reprobadosOverride?: ReadonlySet<string>): ResumenImpactoCurso {
  const repActivos = reprobadosEfectivosCurso(ctx, reprobadosOverride);
  const arrastradas = practicasArrastradasCurso(ctx, reprobadosOverride);
  const planesTodoOk = generarPlanes(ctx, new Set());
  const planesActual = generarPlanes(ctx, repActivos);

  const resumenDe = (p: Plan | undefined) => {
    if (!p) return { n: 0, ultimo: null as number | null };
    const fut = p.semestres.filter((s) => s.tipo === "futuro" || s.tipo === "overflow");
    return { n: fut.length, ultimo: fut.at(-1)?.numero ?? null };
  };
  const ok = resumenDe(planesTodoOk[0]);
  const act = resumenDe(planesActual[0]);
  const pendientesActual = idsPendientes(ctx, repActivos);
  const pendientesTodoOk = idsPendientes(ctx, new Set());

  const porRamo: Record<string, ImpactoRamoCurso> = {};
  for (const id of ctx.st.cursando) {
    if (!ctx.cur.map[id]) continue;
    const basePend = repActivos.has(id) ? pendientesActual : pendientesTodoOk;
    const bloqueaDirectos = (ctx.cur.desbloquea[id] ?? []).filter(
      (h) => basePend.has(h) && !(ctx.st.modoPractica === "quitar" && ctx.cur.map[h]?.reglaPractica),
    );
    let semestresQueAhorraSalvarlo = 0;
    let semestresQueSumaReprobarlo = 0;
    if (repActivos.has(id)) {
      const sinEste = new Set([...(reprobadosOverride ?? idsReprobandoCurso(ctx))].filter((x) => x !== id));
      const salvando = resumenDe(generarPlanes(ctx, sinEste)[0]);
      semestresQueAhorraSalvarlo = Math.max(0, act.n - salvando.n);
    } else {
      const conEste = new Set([...(reprobadosOverride ?? idsReprobandoCurso(ctx)), id]);
      const reprobando = resumenDe(generarPlanes(ctx, conEste)[0]);
      semestresQueSumaReprobarlo = Math.max(0, reprobando.n - act.n);
    }
    porRamo[id] = {
      id,
      bloqueaDirectos,
      pesoCadena: ctx.cur.peso[id] ?? 0,
      semestresQueAhorraSalvarlo,
      semestresQueSumaReprobarlo,
    };
  }

  return {
    ultimoTodoAprobado: ok.ultimo,
    semestresTodoAprobado: ok.n,
    ultimoActual: act.ultimo,
    semestresActual: act.n,
    atrasoSemestres: Math.max(0, act.n - ok.n),
    practicasArrastradas: arrastradas,
    porRamo,
  };
}

// ── Validaciones al editar un plan ──

const ordenSem = (s: SemestrePlan) =>
  s.tipo === "cursando" ? s.numero - 0.5 : s.tipo === "overflow" ? Infinity : s.numero + (s.tipo === "verano" ? 0.5 : 0);

function baseCompletados(ctx: Ctx, reprobadosOverride?: ReadonlySet<string>): Set<string> {
  const base = new Set([...aprobadosSet(ctx), ...cursandoQueAprueban(ctx, reprobadosOverride)]);
  if (ctx.st.modoPractica === "quitar") ctx.cur.ramos.forEach((r) => r.reglaPractica && base.add(r.id));
  return base;
}

/** Cada práctica sigue cumpliendo su regla después de mover o intercambiar ramos. */
function planRespetaPracticas(ctx: Ctx, semestres: SemestrePlan[], reprobadosOverride?: ReadonlySet<string>): boolean {
  const antes = baseCompletados(ctx, reprobadosOverride);
  const periodos = semestres.filter((s) => s.tipo === "futuro" || s.tipo === "verano").sort((a, b) => ordenSem(a) - ordenSem(b));
  for (let i = 0; i < periodos.length;) {
    const inicio = i;
    const orden = ordenSem(periodos[i]);
    // Puede haber varias prácticas en un mismo verano: ninguna cuenta como previa a otra.
    while (i < periodos.length && ordenSem(periodos[i]) === orden) {
      const p = periodos[i++];
      const mismo = new Set(p.ramos.map((r) => r.id));
      for (const r of p.ramos) {
        if (!r.reglaPractica) continue;
        const ev = evaluarReglaPractica(r, antes);
        if (!ev.ok) return false;
        if (p.tipo === "futuro" && !ev.deuda.every((id) => mismo.has(id))) return false;
      }
    }
    for (let j = inicio; j < i; j++) periodos[j].ramos.forEach((r) => antes.add(r.id));
  }
  return true;
}

/** Valida créditos, prerrequisitos y reglas de práctica en todos los semestres futuros de un plan. */
function semestresValidos(ctx: Ctx, semestres: SemestrePlan[], reprobadosOverride?: ReadonlySet<string>): boolean {
  const mc = maxCreditos(ctx);
  for (const s of semestres) {
    if (s.tipo === "futuro" && creditosCarga(ctx, s.ramos) > mc) return false;
  }
  const antes = baseCompletados(ctx, reprobadosOverride);
  const periodos = semestres.filter((s) => s.tipo === "futuro" || s.tipo === "verano").sort((a, b) => ordenSem(a) - ordenSem(b));
  for (let i = 0; i < periodos.length;) {
    const inicio = i;
    const orden = ordenSem(periodos[i]);
    while (i < periodos.length && ordenSem(periodos[i]) === orden) {
      const p = periodos[i++];
      const mismo = p.tipo === "futuro" ? new Set(p.ramos.map((r) => r.id)) : new Set<string>();
      for (const r of p.ramos) {
        if (!cumpleRequisitos(r, antes, mismo)) return false;
      }
    }
    for (let j = inicio; j < i; j++) periodos[j].ramos.forEach((r) => antes.add(r.id));
  }
  return planRespetaPracticas(ctx, semestres, reprobadosOverride);
}

/** Número que tendría un semestre nuevo agregado al final del plan (null si no hay semestres futuros). */
export function nuevoSemestreNumero(plan: Plan): number | null {
  const futuros = plan.semestres.filter((s) => s.tipo === "futuro");
  return futuros.length > 0 ? futuros[futuros.length - 1].numero + 1 : null;
}

/** Quita semestres vacíos y renumera sin dejar saltos al mover ramos. */
function renumerarSemestres(ctx: Ctx, semestres: SemestrePlan[]): SemestrePlan[] {
  const ordenados = semestres.filter((s) => s.ramos.length > 0).sort((a, b) => ordenSem(a) - ordenSem(b));
  const tieneCursando = ordenados.some((s) => s.tipo === "cursando");
  let proxFuturo = tieneCursando ? ctx.st.semestreActual + 1 : ctx.st.semestreActual;
  let ultimoRegular = ctx.st.semestreActual;
  return ordenados.map((s) => {
    if (s.tipo === "cursando") {
      ultimoRegular = ctx.st.semestreActual;
      return { ...s, numero: ctx.st.semestreActual };
    }
    if (s.tipo === "futuro") {
      const numero = proxFuturo++;
      ultimoRegular = numero;
      return { ...s, numero };
    }
    if (s.tipo === "verano") {
      return { ...s, numero: ultimoRegular };
    }
    return { ...s, numero: proxFuturo };
  });
}

function simularMovimiento(ctx: Ctx, plan: Plan, ramoId: string, origen: number, destino: number): SemestrePlan[] | null {
  if (origen === destino) return null;
  const ramo = ctx.cur.map[ramoId];
  if (!ramo) return null;
  const semestres = plan.semestres.map((s) => ({ ...s, ramos: [...s.ramos] }));
  const so = semestres.find((s) => s.numero === origen && s.tipo === "futuro");
  if (!so) return null;
  const i = so.ramos.findIndex((r) => r.id === ramoId);
  if (i === -1) return null;
  let sd = semestres.find((s) => s.numero === destino && s.tipo === "futuro");
  if (!sd) {
    if (destino !== nuevoSemestreNumero(plan)) return null;
    sd = { numero: destino, tipo: "futuro", ramos: [], creditos: 0 };
    semestres.push(sd);
  }
  sd.ramos.push(...so.ramos.splice(i, 1));
  return renumerarSemestres(ctx, semestres);
}

const firmaSemestres = (sems: SemestrePlan[]) =>
  sems.map((s) => `${s.tipo}${s.numero}:${s.ramos.map((r) => r.id).sort().join(",")}`).join("|");

export function puedeMoverRamo(
  ctx: Ctx,
  plan: Plan,
  ramoId: string,
  origen: number,
  destino: number,
  reprobadosOverride?: ReadonlySet<string>,
): boolean {
  const sim = simularMovimiento(ctx, plan, ramoId, origen, destino);
  if (!sim) return false;
  if (firmaSemestres(sim) === firmaSemestres(plan.semestres)) return false;
  return semestresValidos(ctx, sim, reprobadosOverride);
}

/** Explica en palabras simples por qué un ramo no puede moverse a cierto semestre. */
export function motivoBloqueoMovimiento(
  ctx: Ctx,
  plan: Plan,
  ramoId: string,
  origen: number,
  destino: number,
  reprobadosOverride?: ReadonlySet<string>,
): string | null {
  if (puedeMoverRamo(ctx, plan, ramoId, origen, destino, reprobadosOverride)) return null;
  const ramo = ctx.cur.map[ramoId];
  const dest = plan.semestres.find((s) => s.numero === destino && s.tipo === "futuro");
  if (!ramo || origen === destino) return "Mismo semestre";
  const mc = maxCreditos(ctx);
  if (dest && dest.creditos + creditosCarga(ctx, [ramo]) > mc) {
    return `Supera tu tope de ${mc} créditos (hoy tiene ${dest.creditos} cr)`;
  }
  const antes = baseCompletados(ctx, reprobadosOverride);
  plan.semestres.forEach((s) => {
    if ((s.tipo === "futuro" || s.tipo === "verano") && s.numero < destino) s.ramos.forEach((x) => x.id !== ramoId && antes.add(x.id));
  });
  const faltan = ramo.req.filter((id) => !antes.has(id));
  if (faltan.length > 0) {
    return `Requiere aprobar antes ${faltan.map((id) => nombreRamo(ctx, id)).join(", ")}`;
  }
  const depSem = plan.semestres.find(
    (s) => s.tipo === "futuro" && s.numero <= destino && s.ramos.some((x) => x.id !== ramoId && x.req.includes(ramoId)),
  );
  if (depSem) {
    const deps = depSem.ramos.filter((x) => x.id !== ramoId && x.req.includes(ramoId)).map((x) => nombreRamo(ctx, x.id));
    return `Es requisito de ${deps.join(", ")} (sem. ${depSem.numero})`;
  }
  const pracSem = plan.semestres.find(
    (s) => (s.tipo === "futuro" || s.tipo === "verano") && s.numero <= destino && s.ramos.some((x) => x.reglaPractica && x.reqPractica.includes(ramoId)),
  );
  if (pracSem) {
    const pracs = pracSem.ramos.filter((x) => x.reglaPractica && x.reqPractica.includes(ramoId)).map((x) => nombreRamo(ctx, x.id));
    return `Exigido por ${pracs.join(", ")} (sem. ${pracSem.numero})`;
  }
  return "Rompe los requisitos o reglas de práctica profesional";
}

export function moverRamo(
  ctx: Ctx,
  plan: Plan,
  ramoId: string,
  origen: number,
  destino: number,
  reprobadosOverride?: ReadonlySet<string>,
): Plan {
  const sim = simularMovimiento(ctx, plan, ramoId, origen, destino);
  if (!sim) return plan;
  return resumirPlan(ctx, { ...plan, semestres: sim }, true, reprobadosOverride);
}

export function intercambiar(ctx: Ctx, plan: Plan, sw: Intercambio, reprobadosOverride?: ReadonlySet<string>): Plan {
  const semestres = plan.semestres.map((s) => ({ ...s, ramos: [...s.ramos] }));
  const s1 = semestres.find((s) => s.numero === sw.sem1 && s.tipo === "futuro");
  const s2 = semestres.find((s) => s.numero === sw.sem2 && s.tipo === "futuro");
  if (!s1 || !s2) return plan;
  const i1 = s1.ramos.findIndex((r) => r.id === sw.ramo1);
  const i2 = s2.ramos.findIndex((r) => r.id === sw.ramo2);
  if (i1 < 0 || i2 < 0) return plan;
  [s1.ramos[i1], s2.ramos[i2]] = [s2.ramos[i2], s1.ramos[i1]];
  return resumirPlan(ctx, { ...plan, semestres }, true, reprobadosOverride);
}

/** Intercambios de dos ramos entre semestres que respetan requisitos, créditos y oferta. */
function calcularIntercambios(ctx: Ctx, plan: Plan, reprobadosOverride?: ReadonlySet<string>): Intercambio[] {
  const futuros = plan.semestres.filter((s) => s.tipo === "futuro");
  if (futuros.length < 2) return [];
  const semDe: Record<string, number> = {};
  futuros.forEach((s) => s.ramos.forEach((r) => (semDe[r.id] = s.numero)));
  const base = baseCompletados(ctx, reprobadosOverride);
  const mc = maxCreditos(ctx);

  const antesDe = new Map(futuros.map((s) => {
    const done = new Set(base);
    plan.semestres.forEach((p) => (p.tipo === "futuro" || p.tipo === "verano") && p.numero < s.numero && p.ramos.forEach((r) => done.add(r.id)));
    return [s.numero, { done, mismo: new Set(s.ramos.map((r) => r.id)) }] as const;
  }));
  const masTemprano = (id: string) => {
    const r = ctx.cur.map[id];
    for (const s of futuros) {
      const { done, mismo } = antesDe.get(s.numero)!;
      if (cumpleRequisitos(r, done, mismo)) return s.numero;
    }
    return Infinity;
  };
  const masTardio = (id: string) => {
    const deps = (ctx.cur.desbloquea[id] ?? []).filter((d) => semDe[d] !== undefined);
    const minDep = deps.length ? Math.min(...deps.map((d) => semDe[d])) : Infinity;
    const cands = futuros.filter((s) => s.numero < minDep);
    return cands.length ? cands[cands.length - 1].numero : semDe[id];
  };

  const rango: Record<string, [number, number]> = {};
  futuros.forEach((s) => s.ramos.forEach((r) => (rango[r.id] = [masTemprano(r.id), masTardio(r.id)])));

  const out: (Intercambio & { dist: number; mismoTipo: number })[] = [];
  const vistos = new Set<string>();
  for (let i = 0; i < futuros.length; i++)
    for (let j = i + 1; j < futuros.length; j++) {
      const s1 = futuros[i];
      const s2 = futuros[j];
      for (const r1 of s1.ramos)
        for (const r2 of s2.ramos) {
          const [min1, max1] = rango[r1.id];
          const [min2, max2] = rango[r2.id];
          if (!(s2.numero >= min1 && s2.numero <= max1)) continue;
          if (!(s1.numero >= min2 && s1.numero <= max2)) continue;
          const c1 = s1.creditos - creditosCarga(ctx, [r1]) + creditosCarga(ctx, [r2]);
          const c2 = s2.creditos - creditosCarga(ctx, [r2]) + creditosCarga(ctx, [r1]);
          if (c1 > mc || c2 > mc) continue;
          const key = [r1.id, r2.id].sort().join("↔");
          if (vistos.has(key)) continue;
          const sim = plan.semestres.map((s) => ({
            ...s,
            ramos: s === s1 ? s.ramos.map((r) => (r === r1 ? r2 : r)) : s === s2 ? s.ramos.map((r) => (r === r2 ? r1 : r)) : s.ramos,
          }));
          if (!planRespetaPracticas(ctx, sim, reprobadosOverride)) continue;
          vistos.add(key);
          out.push({ ramo1: r1.id, sem1: s1.numero, ramo2: r2.id, sem2: s2.numero, dist: s2.numero - s1.numero, mismoTipo: r1.tipo === r2.tipo ? 1 : 0 });
        }
    }
  out.sort((a, b) => a.dist - b.dist || a.mismoTipo - b.mismoTipo);
  return out.map(({ ramo1, sem1, ramo2, sem2 }) => ({ ramo1, sem1, ramo2, sem2 }));
}

/** Ramos que una práctica deja adeudados según su posición en el plan. */
export function deudaPracticaEnPlan(
  ctx: Ctx,
  plan: Plan,
  sem: SemestrePlan,
  ramo: Ramo,
  reprobadosOverride?: ReadonlySet<string>,
): string[] {
  const antes = new Set(aprobadosSet(ctx));
  if (sem.tipo !== "cursando") cursandoQueAprueban(ctx, reprobadosOverride).forEach((id) => antes.add(id));
  plan.semestres.forEach((s) => {
    if (s.tipo !== "futuro" && s.tipo !== "verano") return;
    const previo = s.numero < sem.numero || (sem.tipo === "verano" && s.tipo === "futuro" && s.numero === sem.numero);
    if (previo) s.ramos.forEach((x) => antes.add(x.id));
  });
  return evaluarReglaPractica(ramo, antes).faltan;
}

// ── Plan guardado y auditoría de vigencia ──

export function guardarPlan(ctx: Ctx, plan: Plan): PlanGuardado {
  return {
    fecha: new Date().toISOString(),
    etiqueta: plan.etiqueta,
    semestreBase: ctx.st.semestreActual,
    semestres: plan.semestres.map((s) => ({ numero: s.numero, tipo: s.tipo, ids: s.ramos.map((r) => r.id) })),
  };
}

const firma = (sems: { tipo: string; numero: number; ids: string[] }[]) => sems.map((s) => `${s.tipo}${s.numero}:${[...s.ids].sort().join(",")}`).join("|");

export function planCoincide(plan: Plan, guardado: PlanGuardado | null): boolean {
  if (!guardado) return false;
  return firma(plan.semestres.map((s) => ({ tipo: s.tipo, numero: s.numero, ids: s.ramos.map((r) => r.id) }))) === firma(guardado.semestres);
}

export function planDesdeGuardado(ctx: Ctx, g: PlanGuardado): Plan {
  return resumirPlan(ctx, {
    etiqueta: g.etiqueta,
    descripcion: "",
    maxRamos: 0,
    semestres: g.semestres.map((s) => ({
      numero: s.numero,
      tipo: s.tipo,
      creditos: 0,
      ramos: s.ids.map((id) => ctx.cur.map[id]).filter(Boolean),
    })),
  }, false); // El plan guardado se muestra sin edición ni ajustes sugeridos.
}

/** Verifica si el plan guardado sigue siendo válido frente a tu avance y notas actuales. */
export function auditarPlanGuardado(
  ctx: Ctx,
  guardado: Plan,
  reprobadosOverride?: ReadonlySet<string>,
): AuditoriaPlanGuardado {
  const apr = aprobadosSet(ctx);
  const pendientes = idsPendientes(ctx, reprobadosOverride);
  const periodos = guardado.semestres
    .filter((s) => s.tipo === "futuro" || s.tipo === "verano" || s.tipo === "overflow")
    .sort((a, b) => ordenSem(a) - ordenSem(b));
  const enPlan = new Set(periodos.flatMap((s) => s.ramos.map((r) => r.id)));
  const faltantes = [...pendientes].filter(
    (id) => !enPlan.has(id) && !(ctx.st.modoPractica === "quitar" && ctx.cur.map[id]?.reglaPractica),
  );
  const yaAprobados = [...enPlan].filter((id) => apr.has(id));

  const bloqueados: { id: string; semestre: number; faltan: string[] }[] = [];
  const antes = baseCompletados(ctx, reprobadosOverride);
  for (let i = 0; i < periodos.length;) {
    const inicio = i;
    const orden = ordenSem(periodos[i]);
    while (i < periodos.length && ordenSem(periodos[i]) === orden) {
      const p = periodos[i++];
      const mismo = p.tipo === "futuro" ? new Set(p.ramos.map((r) => r.id)) : new Set<string>();
      for (const r of p.ramos) {
        if (apr.has(r.id)) continue;
        if (!cumpleRequisitos(r, antes, mismo)) {
          const faltan = r.reglaPractica
            ? evaluarReglaPractica(r, antes).faltan
            : r.req.filter((reqId) => !antes.has(reqId));
          bloqueados.push({ id: r.id, semestre: p.numero, faltan });
        }
      }
    }
    for (let j = inicio; j < i; j++) periodos[j].ramos.forEach((r) => antes.add(r.id));
  }

  const semestreDesactualizado = !!ctx.st.planFijado && ctx.st.planFijado.semestreBase !== ctx.st.semestreActual;
  return {
    valido: !semestreDesactualizado && faltantes.length === 0 && bloqueados.length === 0 && yaAprobados.length === 0,
    semestreDesactualizado,
    faltantes,
    bloqueados,
    yaAprobados,
  };
}
