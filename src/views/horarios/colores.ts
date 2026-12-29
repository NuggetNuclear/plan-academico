// Paleta categórica del design system (validada para daltonismo, modo claro y oscuro).
const PALETA = [
  "var(--s1)",
  "var(--s7)",
  "var(--s3)",
  "var(--s2)",
  "var(--s5)",
  "var(--s4)",
  "var(--s6)",
  "var(--s8)",
] as const;

export function colorDeRamo(codigosSeleccionados: string[], codigo: string): string {
  const idx = codigosSeleccionados.indexOf(codigo);
  return PALETA[(idx >= 0 ? idx : 0) % PALETA.length];
}

export function etiquetaTipoEvento(tipo: string): string | null {
  if (tipo === "laboratorio") return "Lab";
  if (tipo === "ayudantia") return "Ayud.";
  if (tipo === "ayudantia_opcional") return "Ayud. opc.";
  if (tipo === "otro") return "Taller";
  return null;
}

export function resumenBloques(bloques: { dia: string; bloque: string }[]): string {
  if (!bloques.length) return "Sin horario fijo";
  const porBloque = new Map<string, string[]>();
  for (const b of bloques) {
    const arr = porBloque.get(b.bloque) ?? [];
    if (!arr.includes(b.dia)) arr.push(b.dia);
    porBloque.set(b.bloque, arr);
  }
  return [...porBloque.entries()].map(([bl, dias]) => `${dias.join("/")} ${bl}`).join(" · ");
}

/** Devuelve el(los) profesor(es) de laboratorio de una sección, si figuran en sus bloques. */
export function profesorLabDeSeccion(bloques: { tipo: string; profesor?: string }[]): string {
  const profs = new Set<string>();
  for (const b of bloques) {
    if (b.tipo === "laboratorio" && b.profesor?.trim()) profs.add(b.profesor.trim());
  }
  return [...profs].join(" / ");
}
