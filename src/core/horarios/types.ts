// Tipos de datos del Generador de Horarios (Toma de Ramos UDP - EIT).

export type DiaSemana = "LU" | "MA" | "MI" | "JU" | "VI" | "SA";
export type BloqueId = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I";

export const DIAS_SEMANA: { id: DiaSemana; nombre: string; corto: string }[] = [
  { id: "LU", nombre: "Lunes", corto: "Lun" },
  { id: "MA", nombre: "Martes", corto: "Mar" },
  { id: "MI", nombre: "Miércoles", corto: "Mié" },
  { id: "JU", nombre: "Jueves", corto: "Jue" },
  { id: "VI", nombre: "Viernes", corto: "Vie" },
  { id: "SA", nombre: "Sábado", corto: "Sáb" },
];

export const BLOQUES_UDP: { id: BloqueId; inicio: string; fin: string; rango: string }[] = [
  { id: "A", inicio: "08:30", fin: "09:50", rango: "08:30 - 09:50" },
  { id: "B", inicio: "10:00", fin: "11:20", rango: "10:00 - 11:20" },
  { id: "C", inicio: "11:30", fin: "12:50", rango: "11:30 - 12:50" },
  { id: "D", inicio: "13:00", fin: "14:20", rango: "13:00 - 14:20" },
  { id: "E", inicio: "14:30", fin: "15:50", rango: "14:30 - 15:50" },
  { id: "F", inicio: "16:00", fin: "17:20", rango: "16:00 - 17:20" },
  { id: "G", inicio: "17:25", fin: "18:45", rango: "17:25 - 18:45" },
  { id: "H", inicio: "18:50", fin: "20:10", rango: "18:50 - 20:10" },
  { id: "I", inicio: "20:15", fin: "21:35", rango: "20:15 - 21:35" },
];

export type TipoEvento = "catedra" | "ayudantia" | "ayudantia_opcional" | "laboratorio" | "otro";

export interface BloqueEvento {
  dia: DiaSemana;
  bloque: BloqueId;
  tipo: TipoEvento;
  descripcion: string;
  profesor?: string;
}

export interface SeccionOferta {
  /** Código de paquete único (ej. CIT2007_CA01). */
  paquete: string;
  /** Código de la asignatura en la oferta (ej. CIT2007). */
  codigo: string;
  /** Nombre legible de la asignatura. */
  nombre: string;
  creditos: number;
  sede: string;
  /** Etiqueta de sección (ej. "Sección 1"). */
  seccion: string;
  /** Categoría del paquete (ej. "Vacantes de Carrera", "Vacantes FG"). */
  categoria: string;
  vacantes: number;
  /** Profesor(es) principal(es) de cátedra (o del primer evento con docente). */
  profesor: string;
  /** Bloques horarios de esta sección (cátedras, laboratorios, ayudantías). */
  bloques: BloqueEvento[];
  /** true si es modalidad B-Learning. */
  bLearning?: boolean;
  /** true si esta sección se agregó en Modo Ayudante (postulación a ayudantía de ramo aprobado). */
  esPostulacionAyudante?: boolean;
  /** Bloques de cátedra de referencia en Modo Ayudante (no bloquean, pero muestran si topan con tus clases). */
  bloquesCatedraRef?: BloqueEvento[];
}

export interface RamoOferta {
  codigo: string;
  nombre: string;
  creditos: number;
  secciones: SeccionOferta[];
}

export interface OfertaAcademica {
  periodo: string;
  actualizada: string;
  fuente: string;
  ramos: RamoOferta[];
}

export type CriterioOrden = "god" | "ventanas" | "dias" | "temprano" | "tarde";

export type NivelPrioridad = "bajo" | "normal" | "alto";

export interface PreferenciasPuntaje {
  /** Qué tanto penaliza las ventanas entre clases. */
  evitarVentanas: NivelPrioridad;
  /** Qué tanto prioriza concentrar clases en menos días. */
  menosDias: NivelPrioridad;
  /** Qué tanto penaliza entrar al bloque A (08:30). */
  evitarMadrugar: NivelPrioridad;
  /** Qué tanto penaliza salir tarde (bloques G–I). */
  evitarTarde: NivelPrioridad;
  /** Día que el usuario prefiere dejar libre. */
  diaLibrePreferido: "VI" | "LU" | "ninguno";
}

export type PresetGod =
  | "optimoGod"
  | "menosDias"
  | "viernesLibre"
  | "sinBloqueA"
  | "soloManana";

export interface FiltrosGenerador {
  /** Sedes permitidas (vacío = todas). */
  sedes: string[];
  /** Solo "Vacantes de Carrera" (oculta paquetes duplicados de Vacantes FG). */
  soloVacantesCarrera: boolean;
  /** Solo secciones con vacantes > 0. */
  soloConVacantes: boolean;
  /** Ignora topes causados exclusivamente por ayudantías opcionales. */
  ignorarAyudantiaOpcional: boolean;
  /** Ignora topes y ventanas de todas las ayudantías (obligatorias y opcionales). */
  ignorarAyudantias?: boolean;
  /** Códigos de ramos cuyas ayudantías se ignoran (se muestran en gris en la grilla). */
  ignorarAyudantiasRamos?: string[];
  /** Claves "DIA-BLOQUE" (ej. "VI-A") bloqueadas manualmente por el usuario. */
  bloquesBloqueados: string[];
  /** Días completos bloqueados (ej. ["VI", "SA"]). */
  diasBloqueados?: DiaSemana[];
  /** Bloque mínimo permitido (ej. "B" bloquea bloque A en todos los días). */
  desdeBloque?: BloqueId | null;
  /** Bloque máximo permitido (ej. "G" bloquea H e I en todos los días). */
  hastaBloque?: BloqueId | null;
  /** Máximo de ventanas permitidas en el horario (null/undefined = sin límite). */
  maxVentanas?: number | null;
  /** Sección fijada (paquete) por código de ramo. */
  seccionesFijas: Record<string, string>;
  /** Paquetes excluidos manualmente por el usuario. */
  paquetesExcluidos: string[];
  /** Criterio principal de ordenamiento. */
  orden: CriterioOrden;
  /** Preferencias personales que ajustan los pesos del puntuador óptimo. */
  preferenciasPuntaje?: PreferenciasPuntaje;
  /** Presets rápidos GOD activos (componibles con bloquesBloqueados manuales). */
  presets?: PresetGod[];
}

export interface MetricasHorario {
  ventanas: number;
  diasConClases: number;
  primerBloque: number; // 0..8 (A..I), 9 si sin bloques
  ultimoBloque: number; // 0..8 (A..I), -1 si sin bloques
  tieneSabado: boolean;
  /** Puntaje compuesto 0..100 (mayor = mejor horario). */
  puntajeGod: number;
  /** Penalización cruda (menor = mejor; evita empate por clamp en semestres pesados). */
  penalizacion: number;
  /** true si el viernes queda completamente libre. */
  viernesLibre: boolean;
  /** true si el lunes queda completamente libre. */
  lunesLibre: boolean;
  /** Cantidad de bloques extremos usados (A 08:30, H 18:50, I 20:15). */
  bloquesExtremos: number;
  /** true si todas las secciones del horario tienen vacantes > 0. */
  todasConVacantes: boolean;
}

export interface HorarioGenerado {
  id: string;
  secciones: SeccionOferta[];
  metricas: MetricasHorario;
}

export interface TopeAyudantia {
  /** Sección de ayudantía que genera el tope. */
  ayudantia: SeccionOferta;
  /** Otra sección con la que choca (ramo regular u otra sección de ayudantía). */
  con: SeccionOferta;
  dia: DiaSemana;
  bloque: BloqueId;
  /** true si el tope ocurre entre dos secciones de ayudantía. */
  entreAyudantias: boolean;
  /** Mensaje legible del tope (ej. "CIT2007 S1 choca con CIT3000 en MI-D"). */
  mensaje: string;
}

export interface HorarioFavorito {
  id: string;
  nombre: string;
  fecha: string;
  paquetes: string[];
  /** Paquetes de postulación a ayudantía incluidos en esta opción. */
  ayudantiasPaquetes?: string[];
  /** Métricas rápidas guardadas para comparar opciones sin recalcular. */
  resumen?: {
    ventanas: number;
    diasConClases: number;
    puntajeGod: number;
    totalRamos: number;
  };
}
