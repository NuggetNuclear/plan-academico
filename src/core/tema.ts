/**
 * Motor de temas y personalización de color con verificación WCAG 2.1.
 * Sin dependencias externas.
 */

export type NivelContraste = "AAA" | "AA" | "AA-grande" | "insuficiente";

export type PresetAcentoId =
  | "indigo"
  | "oceano"
  | "esmeralda"
  | "ambar"
  | "rosa"
  | "carmesi"
  | "violeta"
  | "grafito"
  | "personalizado";

export type PresetSuperficieId =
  | "estandar"
  | "minimal"
  | "calido"
  | "amoled"
  | "alto-contraste";

export type PaletaRamosId = "daltonismo" | "pastel" | "vibrante" | "monocromo";

export type RadioEstilo = "suave" | "clasico" | "compacto";

export interface AparienciaConfig {
  acento: PresetAcentoId;
  acentoCustom: string;
  superficie: PresetSuperficieId;
  paletaRamos: PaletaRamosId;
  radio: RadioEstilo;
}

export interface PresetAcento {
  id: Exclude<PresetAcentoId, "personalizado">;
  nombre: string;
  claro: string;
  oscuro: string;
}

export interface TokensSuperficie {
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  line: string;
  lineStrong: string;
  fg: string;
  fg2: string;
  fg3: string;
  ok: string;
  info: string;
  warn: string;
  danger: string;
  relPrereq: string;
  relUnlock: string;
  relPartial: string;
}

export interface PresetSuperficie {
  id: PresetSuperficieId;
  nombre: string;
  descripcion: string;
  claro: TokensSuperficie;
  oscuro: TokensSuperficie;
}

export interface PaletaRamos {
  id: PaletaRamosId;
  nombre: string;
  descripcion: string;
  claro: readonly [string, string, string, string, string, string, string, string];
  oscuro: readonly [string, string, string, string, string, string, string, string];
}

export interface ParContraste {
  id: string;
  etiqueta: string;
  fg: string;
  bg: string;
  ratio: number;
  nivel: NivelContraste;
}

export interface AuditoriaContraste {
  pares: ParContraste[];
  minimo: number;
  nivelGlobal: NivelContraste;
  cumpleAA: boolean;
  cumpleAAA: boolean;
}

export const APARIENCIA_DEFECTO: AparienciaConfig = {
  acento: "indigo",
  acentoCustom: "#5b47f0",
  superficie: "estandar",
  paletaRamos: "daltonismo",
  radio: "suave",
};

export const PRESETS_ACENTO: readonly PresetAcento[] = [
  { id: "indigo", nombre: "Índigo", claro: "#5b47f0", oscuro: "#8e80ff" },
  { id: "oceano", nombre: "Océano", claro: "#0b6bcb", oscuro: "#5cb2ff" },
  { id: "esmeralda", nombre: "Esmeralda", claro: "#08734f", oscuro: "#34d399" },
  { id: "ambar", nombre: "Ámbar", claro: "#9a5500", oscuro: "#f5b841" },
  { id: "rosa", nombre: "Rosa", claro: "#be185d", oscuro: "#f472b6" },
  { id: "carmesi", nombre: "Carmesí", claro: "#c0262d", oscuro: "#f87171" },
  { id: "violeta", nombre: "Violeta", claro: "#7c3aed", oscuro: "#b48bff" },
  { id: "grafito", nombre: "Grafito", claro: "#3b4256", oscuro: "#b4bdd4" },
];

export const PRESETS_SUPERFICIE: readonly PresetSuperficie[] = [
  {
    id: "estandar",
    nombre: "Estándar",
    descripcion: "Equilibrado con tinte índigo suave.",
    claro: {
      bg: "#f3f2fa",
      surface: "#ffffff",
      surface2: "#f1f0f9",
      surface3: "#e8e6f4",
      line: "#e6e4f0",
      lineStrong: "#858ca3",
      fg: "#1b1d33",
      fg2: "#4b4f6a",
      fg3: "#5d6178",
      ok: "#08734f",
      info: "#245fb5",
      warn: "#8a5200",
      danger: "#ba2929",
      relPrereq: "#965a00",
      relUnlock: "#096f85",
      relPartial: "#6645c4",
    },
    oscuro: {
      bg: "#0c0d16",
      surface: "#161827",
      surface2: "#1d2033",
      surface3: "#262a40",
      line: "#272b40",
      lineStrong: "#69738d",
      fg: "#eef0f8",
      fg2: "#a8aec6",
      fg3: "#9ba4bf",
      ok: "#2fc48c",
      info: "#5ea2f2",
      warn: "#f0b23c",
      danger: "#f06a6a",
      relPrereq: "#f0b23c",
      relUnlock: "#3cc3dc",
      relPartial: "#a894ff",
    },
  },
  {
    id: "minimal",
    nombre: "Minimal",
    descripcion: "Neutro puro sin tintes de color.",
    claro: {
      bg: "#f6f7f9",
      surface: "#ffffff",
      surface2: "#f0f2f5",
      surface3: "#e5e8ed",
      line: "#e2e5eb",
      lineStrong: "#7d8594",
      fg: "#14161a",
      fg2: "#464b56",
      fg3: "#595f6c",
      ok: "#08734f",
      info: "#205cb0",
      warn: "#8a5200",
      danger: "#b82828",
      relPrereq: "#965a00",
      relUnlock: "#096f85",
      relPartial: "#6645c4",
    },
    oscuro: {
      bg: "#101114",
      surface: "#181a1f",
      surface2: "#21242b",
      surface3: "#2b2f38",
      line: "#2c303a",
      lineStrong: "#6e7687",
      fg: "#f2f4f8",
      fg2: "#aeb4c0",
      fg3: "#9ba2b0",
      ok: "#34cc94",
      info: "#63a6f5",
      warn: "#f2b544",
      danger: "#f27272",
      relPrereq: "#f2b544",
      relUnlock: "#42c8e0",
      relPartial: "#ad99ff",
    },
  },
  {
    id: "calido",
    nombre: "Cálido",
    descripcion: "Papel suave en claro y café profundo en oscuro.",
    claro: {
      bg: "#f6f2ea",
      surface: "#fffdf9",
      surface2: "#f1ebe0",
      surface3: "#e6dfd2",
      line: "#e4dccf",
      lineStrong: "#8b8173",
      fg: "#231d17",
      fg2: "#54493d",
      fg3: "#665a4d",
      ok: "#07704c",
      info: "#1f5aa8",
      warn: "#874f00",
      danger: "#b52626",
      relPrereq: "#8f5400",
      relUnlock: "#086c80",
      relPartial: "#6242bd",
    },
    oscuro: {
      bg: "#13100e",
      surface: "#1d1815",
      surface2: "#26201c",
      surface3: "#312a24",
      line: "#332c26",
      lineStrong: "#7d7166",
      fg: "#f5efe6",
      fg2: "#bdb2a4",
      fg3: "#aba092",
      ok: "#38cf96",
      info: "#6aaaf5",
      warn: "#f5b846",
      danger: "#f57676",
      relPrereq: "#f5b846",
      relUnlock: "#47cce3",
      relPartial: "#b39eff",
    },
  },
  {
    id: "amoled",
    nombre: "AMOLED",
    descripcion: "Negro puro en modo oscuro para pantallas OLED.",
    claro: {
      bg: "#f2f4f8",
      surface: "#ffffff",
      surface2: "#eaedf4",
      surface3: "#dfe4ee",
      line: "#dde2ec",
      lineStrong: "#7b8499",
      fg: "#0f121c",
      fg2: "#42485c",
      fg3: "#565d73",
      ok: "#08734f",
      info: "#205cb0",
      warn: "#8a5200",
      danger: "#ba2929",
      relPrereq: "#965a00",
      relUnlock: "#096f85",
      relPartial: "#6645c4",
    },
    oscuro: {
      bg: "#000000",
      surface: "#0b0c12",
      surface2: "#141620",
      surface3: "#1d202e",
      line: "#222636",
      lineStrong: "#6d7691",
      fg: "#f5f7fc",
      fg2: "#b2b8cc",
      fg3: "#9ea6bd",
      ok: "#2fc48c",
      info: "#5ea2f2",
      warn: "#f0b23c",
      danger: "#f06a6a",
      relPrereq: "#f0b23c",
      relUnlock: "#3cc3dc",
      relPartial: "#a894ff",
    },
  },
  {
    id: "alto-contraste",
    nombre: "Alto contraste",
    descripcion: "Máxima legibilidad con estándar WCAG AAA (≥ 7:1).",
    claro: {
      bg: "#ffffff",
      surface: "#ffffff",
      surface2: "#f0f2f7",
      surface3: "#e2e6f0",
      line: "#5c6378",
      lineStrong: "#1b1f2e",
      fg: "#000000",
      fg2: "#1e2230",
      fg3: "#363b4d",
      ok: "#005a3b",
      info: "#0d4799",
      warn: "#6e3f00",
      danger: "#9c1414",
      relPrereq: "#6e3f00",
      relUnlock: "#005568",
      relPartial: "#47259e",
    },
    oscuro: {
      bg: "#000000",
      surface: "#0a0b10",
      surface2: "#141620",
      surface3: "#1f2230",
      line: "#8c94ad",
      lineStrong: "#e2e6f2",
      fg: "#ffffff",
      fg2: "#e1e5f2",
      fg3: "#c5cce0",
      ok: "#4ce6ab",
      info: "#7ec0ff",
      warn: "#ffd066",
      danger: "#ff8c8c",
      relPrereq: "#ffd066",
      relUnlock: "#6ee0f5",
      relPartial: "#c4b5ff",
    },
  },
];

export const PALETAS_RAMOS: readonly PaletaRamos[] = [
  {
    id: "daltonismo",
    nombre: "Daltonismo",
    descripcion: "Colores diferenciables validados para daltonismo.",
    claro: ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"],
    oscuro: ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#008300", "#9085e9", "#e66767"],
  },
  {
    id: "pastel",
    nombre: "Pastel",
    descripcion: "Tonos suaves y armónicos.",
    claro: ["#5b8fd9", "#e08568", "#4ab391", "#d9a74a", "#d984ab", "#5ea368", "#887ad6", "#d96c75"],
    oscuro: ["#7aa7e6", "#e69a82", "#67c7a7", "#e6bc6a", "#e69bbf", "#7bbf84", "#a398e6", "#e6858d"],
  },
  {
    id: "vibrante",
    nombre: "Vibrante",
    descripcion: "Alta saturación para distinguir tipos al instante.",
    claro: ["#0066ff", "#ff5500", "#00a86b", "#e69500", "#e61980", "#169c24", "#6b21ff", "#e6192e"],
    oscuro: ["#3d8bff", "#ff7533", "#19cf8c", "#ffb01f", "#ff4da6", "#2ecc40", "#9561ff", "#ff4d5e"],
  },
  {
    id: "monocromo",
    nombre: "Monocromo",
    descripcion: "Escala sobria de grises e índigos.",
    claro: ["#2b3248", "#434c6b", "#5c668a", "#747fa3", "#36415c", "#515e7d", "#6c7999", "#8793b2"],
    oscuro: ["#d0d6ea", "#b4bdd8", "#98a3c4", "#7e8ab0", "#c2cae0", "#a6b1cf", "#8b97ba", "#717da3"],
  },
];

const RADIOS: Record<RadioEstilo, { card: string; input: string; btn: string }> = {
  suave: { card: "1.4rem", input: "0.8rem", btn: "0.75rem" },
  clasico: { card: "0.85rem", input: "0.55rem", btn: "0.5rem" },
  compacto: { card: "0.45rem", input: "0.35rem", btn: "0.35rem" },
};

const CLAVES_GESTIONADAS: readonly string[] = [
  "--bg",
  "--surface",
  "--surface-2",
  "--surface-3",
  "--line",
  "--line-strong",
  "--fg",
  "--fg-2",
  "--fg-3",
  "--accent",
  "--accent-hover",
  "--accent-fg",
  "--accent-soft",
  "--accent-line",
  "--ok",
  "--ok-soft",
  "--info",
  "--info-soft",
  "--warn",
  "--warn-soft",
  "--danger",
  "--danger-soft",
  "--rel-prereq",
  "--rel-unlock",
  "--rel-partial",
  "--s1",
  "--s2",
  "--s3",
  "--s4",
  "--s5",
  "--s6",
  "--s7",
  "--s8",
  "--hero",
  "--hero-fg",
  "--radius-card",
  "--radius-input",
  "--radius-btn",
];

// ── Utilidades de color WCAG 2.1 ──

const RE_HEX_6 = /^#?[0-9a-f]{6}$/i;
const RE_HEX_3 = /^#?[0-9a-f]{3}$/i;

export function normalizarHex(hex: string, respaldo = "#5b47f0"): string {
  const limpio = (hex ?? "").trim();
  if (RE_HEX_6.test(limpio)) {
    const raw = limpio.startsWith("#") ? limpio.slice(1) : limpio;
    return `#${raw.toLowerCase()}`;
  }
  if (RE_HEX_3.test(limpio)) {
    const raw = limpio.startsWith("#") ? limpio.slice(1) : limpio;
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toLowerCase();
  }
  return respaldo;
}

export function hexARgb(hex: string): [number, number, number] {
  const norm = normalizarHex(hex, "#000000").slice(1);
  return [
    parseInt(norm.slice(0, 2), 16),
    parseInt(norm.slice(2, 4), 16),
    parseInt(norm.slice(4, 6), 16),
  ];
}

export function rgbAHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function rgbAHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case rn:
        h = ((gn - bn) / d) % 6;
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, s, l];
}

function hslARgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hn < 60) [r1, g1, b1] = [c, x, 0];
  else if (hn < 120) [r1, g1, b1] = [x, c, 0];
  else if (hn < 180) [r1, g1, b1] = [0, c, x];
  else if (hn < 240) [r1, g1, b1] = [0, x, c];
  else if (hn < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return [(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255];
}

function canalLineal(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** Luminancia relativa según WCAG 2.1 (0 = negro, 1 = blanco). */
export function luminanciaRelativa(hex: string): number {
  const [r, g, b] = hexARgb(hex);
  return 0.2126 * canalLineal(r) + 0.7152 * canalLineal(g) + 0.0722 * canalLineal(b);
}

/** Ratio de contraste WCAG 2.1 entre dos colores hex (1 a 21). */
export function ratioContraste(hex1: string, hex2: string): number {
  const l1 = luminanciaRelativa(hex1);
  const l2 = luminanciaRelativa(hex2);
  const mayor = Math.max(l1, l2);
  const menor = Math.min(l1, l2);
  return (mayor + 0.05) / (menor + 0.05);
}

export function nivelContraste(ratio: number): NivelContraste {
  if (ratio >= 7) return "AAA";
  if (ratio >= 4.5) return "AA";
  if (ratio >= 3) return "AA-grande";
  return "insuficiente";
}

/** Elige texto blanco o tinta oscura según cuál logre mayor contraste sobre `hex`. */
export function textoSobreFondo(hex: string): "#ffffff" | "#0d1020" {
  const claro = "#ffffff";
  const oscuro = "#0d1020";
  return ratioContraste(claro, hex) >= ratioContraste(oscuro, hex) ? claro : oscuro;
}

/**
 * Ajusta la luminosidad de un color de acento para garantizar contraste mínimo
 * contra todos los fondos dados (`--surface`, `--bg`) y simultáneamente asegurar
 * que `textoSobreFondo(acento)` también cumpla el mismo contraste mínimo.
 */
export function ajustarAcentoContraste(
  hex: string,
  fondos: readonly string[],
  objetivoMinimo = 4.5,
  oscuro = false,
): string {
  const base = normalizarHex(hex);
  const cumple = (c: string) => {
    const fg = textoSobreFondo(c);
    if (ratioContraste(fg, c) < objetivoMinimo) return false;
    return fondos.every((f) => ratioContraste(c, f) >= objetivoMinimo);
  };

  if (cumple(base)) return base;

  const [r, g, b] = hexARgb(base);
  const [h, s, l0] = rgbAHsl(r, g, b);

  // Buscamos en la dirección natural del tema (oscurecer en claro, aclarar en oscuro)
  // con pasos finos para alterar el color lo menos posible.
  const pasos = 100;
  for (let i = 1; i <= pasos; i++) {
    const t = i / pasos;
    const l = oscuro ? l0 + (0.96 - l0) * t : l0 * (1 - t);
    const sat = oscuro ? Math.min(s, 0.92) : s;
    const [nr, ng, nb] = hslARgb(h, sat, l);
    const candidato = rgbAHex(nr, ng, nb);
    if (cumple(candidato)) return candidato;
  }

  // Si el color era extremo (p. ej. muy claro en oscuro o muy oscuro en claro),
  // exploramos toda la escala de luminosidad para encontrar el candidato más cercano.
  let mejor = oscuro ? "#e6e8f5" : "#181a2e";
  let mejorDist = Infinity;
  for (let i = 0; i <= 100; i++) {
    const l = i / 100;
    const [nr, ng, nb] = hslARgb(h, s, l);
    const candidato = rgbAHex(nr, ng, nb);
    if (cumple(candidato)) {
      const dist = Math.abs(l - l0);
      if (dist < mejorDist) {
        mejorDist = dist;
        mejor = candidato;
      }
    }
  }
  return mejor;
}

function rgbCssSoft(hex: string, alpha: number): string {
  const [r, g, b] = hexARgb(hex);
  return `rgb(${r} ${g} ${b} / ${alpha})`;
}

function derivarHover(acento: string, oscuro: boolean): string {
  const [r, g, b] = hexARgb(acento);
  const [h, s, l] = rgbAHsl(r, g, b);
  const nuevoL = oscuro ? Math.min(0.95, l + 0.06) : Math.max(0.08, l - 0.06);
  const [nr, ng, nb] = hslARgb(h, s, nuevoL);
  return rgbAHex(nr, ng, nb);
}

function derivarHero(acento: string, oscuro: boolean, objetivoMinimo: number): { hero: string; heroFg: "#ffffff" | "#0d1020" } {
  const [r, g, b] = hexARgb(acento);
  const [h, s, l] = rgbAHsl(r, g, b);
  // Base del hero más profunda y rica para que el texto destaque con claridad.
  const lBase = oscuro ? Math.min(0.46, Math.max(0.32, l - 0.2)) : Math.min(0.48, Math.max(0.3, l));
  const sat = Math.max(0.35, Math.min(0.88, s));

  const stops = [0, 12, 24].map((dh, idx) => {
    const lStop = Math.max(0.18, Math.min(0.62, lBase + idx * 0.05));
    const [sr, sg, sb] = hslARgb(h + dh, sat, lStop);
    return rgbAHex(sr, sg, sb);
  });

  // Verificamos contraste de heroFg contra los 3 stops; si no cumple, ajustamos stops.
  let heroFg = textoSobreFondo(stops[1]);
  const cumpleHero = (lista: string[], fg: string) =>
    lista.every((st) => ratioContraste(fg, st) >= objetivoMinimo);

  if (!cumpleHero(stops, heroFg)) {
    const ajustados = stops.map((st) => {
      const [sr, sg, sb] = hexARgb(st);
      const [sh, ss, sl] = rgbAHsl(sr, sg, sb);
      const haciaOscuro = heroFg === "#ffffff";
      for (let i = 1; i <= 60; i++) {
        const nl = haciaOscuro ? sl * (1 - i / 60) : sl + (0.95 - sl) * (i / 60);
        const [nr, ng, nb] = hslARgb(sh, ss, nl);
        const c = rgbAHex(nr, ng, nb);
        if (ratioContraste(heroFg, c) >= objetivoMinimo) return c;
      }
      return haciaOscuro ? "#121426" : "#f0f2fa";
    });
    return {
      hero: `linear-gradient(140deg, ${ajustados[0]} 0%, ${ajustados[1]} 55%, ${ajustados[2]} 100%)`,
      heroFg,
    };
  }

  return {
    hero: `linear-gradient(140deg, ${stops[0]} 0%, ${stops[1]} 55%, ${stops[2]} 100%)`,
    heroFg,
  };
}

// ── Normalización y derivación de tokens ──

const IDS_ACENTO = new Set<string>([...PRESETS_ACENTO.map((p) => p.id), "personalizado"]);
const IDS_SUPERFICIE = new Set<string>(PRESETS_SUPERFICIE.map((p) => p.id));
const IDS_PALETA = new Set<string>(PALETAS_RAMOS.map((p) => p.id));
const IDS_RADIO = new Set<string>(["suave", "clasico", "compacto"]);

export function normalizarApariencia(raw: unknown): AparienciaConfig {
  if (!raw || typeof raw !== "object") return { ...APARIENCIA_DEFECTO };
  const obj = raw as Record<string, unknown>;
  const acento = IDS_ACENTO.has(String(obj.acento))
    ? (obj.acento as PresetAcentoId)
    : APARIENCIA_DEFECTO.acento;
  const acentoCustom =
    typeof obj.acentoCustom === "string"
      ? normalizarHex(obj.acentoCustom, APARIENCIA_DEFECTO.acentoCustom)
      : APARIENCIA_DEFECTO.acentoCustom;
  const superficie = IDS_SUPERFICIE.has(String(obj.superficie))
    ? (obj.superficie as PresetSuperficieId)
    : APARIENCIA_DEFECTO.superficie;
  const paletaRamos = IDS_PALETA.has(String(obj.paletaRamos))
    ? (obj.paletaRamos as PaletaRamosId)
    : APARIENCIA_DEFECTO.paletaRamos;
  const radio = IDS_RADIO.has(String(obj.radio))
    ? (obj.radio as RadioEstilo)
    : APARIENCIA_DEFECTO.radio;
  return { acento, acentoCustom, superficie, paletaRamos, radio };
}

export function esAparienciaDefecto(config: AparienciaConfig): boolean {
  return (
    config.acento === APARIENCIA_DEFECTO.acento &&
    config.superficie === APARIENCIA_DEFECTO.superficie &&
    config.paletaRamos === APARIENCIA_DEFECTO.paletaRamos &&
    config.radio === APARIENCIA_DEFECTO.radio
  );
}

export function derivarTokensTema(config: AparienciaConfig, oscuro: boolean): Record<string, string> {
  const cfg = normalizarApariencia(config);
  const presetSup =
    PRESETS_SUPERFICIE.find((p) => p.id === cfg.superficie) ?? PRESETS_SUPERFICIE[0];
  const sup = oscuro ? presetSup.oscuro : presetSup.claro;

  const objetivoContraste = cfg.superficie === "alto-contraste" ? 7 : 4.5;

  let acentoBase: string;
  if (cfg.acento === "personalizado") {
    acentoBase = normalizarHex(cfg.acentoCustom, APARIENCIA_DEFECTO.acentoCustom);
  } else {
    const presetAc = PRESETS_ACENTO.find((p) => p.id === cfg.acento) ?? PRESETS_ACENTO[0];
    acentoBase = oscuro ? presetAc.oscuro : presetAc.claro;
  }

  const accent = ajustarAcentoContraste(acentoBase, [sup.surface, sup.bg], objetivoContraste, oscuro);
  const accentHover = ajustarAcentoContraste(
    derivarHover(accent, oscuro),
    [sup.surface, sup.bg],
    objetivoContraste,
    oscuro,
  );
  const accentFg = textoSobreFondo(accent);
  const { hero, heroFg } = derivarHero(accent, oscuro, objetivoContraste);

  const paleta = PALETAS_RAMOS.find((p) => p.id === cfg.paletaRamos) ?? PALETAS_RAMOS[0];
  const ramos = oscuro ? paleta.oscuro : paleta.claro;
  const radios = RADIOS[cfg.radio];

  return {
    "--bg": sup.bg,
    "--surface": sup.surface,
    "--surface-2": sup.surface2,
    "--surface-3": sup.surface3,
    "--line": sup.line,
    "--line-strong": sup.lineStrong,
    "--fg": sup.fg,
    "--fg-2": sup.fg2,
    "--fg-3": sup.fg3,
    "--accent": accent,
    "--accent-hover": accentHover,
    "--accent-fg": accentFg,
    "--accent-soft": rgbCssSoft(accent, oscuro ? 0.16 : 0.1),
    "--accent-line": rgbCssSoft(accent, oscuro ? 0.42 : 0.32),
    "--ok": sup.ok,
    "--ok-soft": rgbCssSoft(sup.ok, oscuro ? 0.14 : 0.1),
    "--info": sup.info,
    "--info-soft": rgbCssSoft(sup.info, oscuro ? 0.15 : 0.1),
    "--warn": sup.warn,
    "--warn-soft": rgbCssSoft(sup.warn, oscuro ? 0.15 : 0.13),
    "--danger": sup.danger,
    "--danger-soft": rgbCssSoft(sup.danger, oscuro ? 0.14 : 0.09),
    "--rel-prereq": sup.relPrereq,
    "--rel-unlock": sup.relUnlock,
    "--rel-partial": sup.relPartial,
    "--s1": ramos[0],
    "--s2": ramos[1],
    "--s3": ramos[2],
    "--s4": ramos[3],
    "--s5": ramos[4],
    "--s6": ramos[5],
    "--s7": ramos[6],
    "--s8": ramos[7],
    "--hero": hero,
    "--hero-fg": heroFg,
    "--radius-card": radios.card,
    "--radius-input": radios.input,
    "--radius-btn": radios.btn,
  };
}

/**
 * Aplica los tokens de apariencia sobre `document.documentElement.style`.
 * Cuando la configuración es la de defecto, elimina los overrides inline para
 * dejar intactos los estilos base de CSS sin sobrecarga.
 */
export function aplicarApariencia(
  config: AparienciaConfig,
  oscuro: boolean,
  root?: HTMLElement,
): void {
  const el = root ?? (typeof document !== "undefined" ? document.documentElement : undefined);
  if (!el) return;

  const cfg = normalizarApariencia(config);
  if (esAparienciaDefecto(cfg)) {
    for (const clave of CLAVES_GESTIONADAS) {
      el.style.removeProperty(clave);
    }
    return;
  }

  const tokens = derivarTokensTema(cfg, oscuro);
  for (const [clave, valor] of Object.entries(tokens)) {
    el.style.setProperty(clave, valor);
  }
}

/**
 * Audita los ratios de contraste WCAG 2.1 de los pares clave del tema resultante.
 */
export function auditarContrasteTema(config: AparienciaConfig, oscuro: boolean): AuditoriaContraste {
  const t = derivarTokensTema(config, oscuro);
  const definiciones: Array<{ id: string; etiqueta: string; fg: string; bg: string }> = [
    { id: "fg-bg", etiqueta: "Texto principal sobre fondo", fg: t["--fg"], bg: t["--bg"] },
    { id: "fg-surface", etiqueta: "Texto principal sobre tarjeta", fg: t["--fg"], bg: t["--surface"] },
    { id: "fg2-surface", etiqueta: "Texto secundario sobre tarjeta", fg: t["--fg-2"], bg: t["--surface"] },
    { id: "fg3-surface", etiqueta: "Texto terciario sobre tarjeta", fg: t["--fg-3"], bg: t["--surface"] },
    { id: "accent-fg", etiqueta: "Texto sobre botón de acento", fg: t["--accent-fg"], bg: t["--accent"] },
    { id: "accent-surface", etiqueta: "Acento sobre tarjeta", fg: t["--accent"], bg: t["--surface"] },
    { id: "accent-bg", etiqueta: "Acento sobre fondo", fg: t["--accent"], bg: t["--bg"] },
    { id: "ok-surface", etiqueta: "Estado aprobado sobre tarjeta", fg: t["--ok"], bg: t["--surface"] },
    { id: "info-surface", etiqueta: "Estado info sobre tarjeta", fg: t["--info"], bg: t["--surface"] },
    { id: "warn-surface", etiqueta: "Estado alerta sobre tarjeta", fg: t["--warn"], bg: t["--surface"] },
    { id: "danger-surface", etiqueta: "Estado peligro sobre tarjeta", fg: t["--danger"], bg: t["--surface"] },
  ];

  const pares: ParContraste[] = definiciones.map((d) => {
    const ratio = Math.round(ratioContraste(d.fg, d.bg) * 100) / 100;
    return {
      ...d,
      ratio,
      nivel: nivelContraste(ratio),
    };
  });

  const minimo = Math.min(...pares.map((p) => p.ratio));
  return {
    pares,
    minimo,
    nivelGlobal: nivelContraste(minimo),
    cumpleAA: minimo >= 4.5,
    cumpleAAA: minimo >= 7,
  };
}
