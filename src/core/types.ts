// ── Definición de mallas (lo que viene en public/carreras/*.json) ──

interface ReglaPractica {
  /** Debe estar aprobado todo hasta este semestre (incluido inglés). */
  hastaSemestre: number;
  /** Ramos que se pueden deber y cursar en paralelo. */
  maxDeuda?: number;
  /** Ramos que nunca se pueden deber. */
  sinDeuda?: string[];
}

export interface ViaTitulacion {
  codigo: string;
  nombre: string;
  /** Máximo de asignaturas de la malla (hasta S10) que se pueden deber al inscribirla. */
  maxPendientes: number;
  /** Resumen reglamentario para mostrar en Horarios y Ayuda. */
  descripcion: string;
}

export interface RamoDef {
  id: string;
  sigla?: string;
  /** Otros códigos con que los reportes o la oferta de la UDP informan este mismo ramo. */
  equivalentes?: string[];
  nombre: string;
  creditos: number;
  semestre: number;
  req?: string[];
  tipo?: string;
  /** Área de conocimiento para medir fortalezas en Estadísticas (sin área no se cuenta). */
  area?: string;
  reglaPractica?: ReglaPractica;
  /** Vías reglamentarias de titulación (ej. Examen, Memoria, Taller Profesional, Paper). */
  viasTitulacion?: ViaTitulacion[];
  aviso?: string;
}

export type MallaId = "inf" | "inf-nueva";

export interface MallaOpcion {
  id: MallaId;
  archivo: string;
  nombre: string;
  nombreCorto: string;
  descripcion: string;
}

export interface MallaDef {
  id: string;
  carrera: string;
  universidad: string;
  siglaUniversidad?: string;
  periodoVerano?: string;
  maxCreditosSemestre: number;
  semestresObjetivo: number;
  nivelesIngles?: string[];
  tipos?: Record<string, string>;
  areas?: Record<string, string>;
  ramos: RamoDef[];
}

// ── Malla ya resuelta para la ruta y configuración actuales ──

export interface Ramo extends RamoDef {
  req: string[];
  tipo: string;
  /** Para prácticas con regla: todo lo que exige aprobado hasta su semestre. */
  reqPractica: string[];
}
