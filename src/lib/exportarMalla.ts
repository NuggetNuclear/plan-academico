import { aprobadosSet, calcularPPA, esEximido, estadoRamo, infoAprobacion, nombreRamo, notaRamo, resumenCreditos, siglaRamo, type Ctx, type EstadoRamo } from "../core/academic";
import { rutaCritica } from "../core/curriculum";
import { fmtNota, LOCALE, NOTA_APROB } from "../core/format";
import { idsPendientes } from "../core/planner";
import type { Ramo } from "../core/types";
import { escaparHTML as esc } from "./imprimir";

export interface OpcionesExportar {
  nombre: string;
  resumen: boolean;
  notas: boolean;
  semestreAprobacion: boolean;
  siglas: boolean;
  tipos: boolean;
  progresoSemestre: boolean;
  rutaCritica: boolean;
  ahorroTinta: boolean;
}

export const OPCIONES_DEFECTO: OpcionesExportar = {
  nombre: "",
  resumen: true,
  notas: true,
  semestreAprobacion: true,
  siglas: true,
  tipos: true,
  progresoSemestre: true,
  rutaCritica: false,
  ahorroTinta: false,
};

// Agrupación por escuela según el prefijo de la sigla (el PDF siempre se imprime en claro).
const ESCUELAS = [
  { id: "pc", nombre: "Plan Común", color: "#6250d6" },
  { id: "cit", nombre: "Escuela de Informática y Telecomunicaciones", color: "#2a78d6" },
  { id: "cii", nombre: "Escuela de Ingeniería Industrial", color: "#eb6834" },
  { id: "cb", nombre: "Ciencias Básicas", color: "#1baf7a" },
  { id: "ing", nombre: "Inglés", color: "#e87ba4" },
  { id: "fg", nombre: "Formación General", color: "#eda100" },
  { id: "otro", nombre: "Otros", color: "#8a90a8" },
] as const;
type Escuela = (typeof ESCUELAS)[number];

// Plan común de Ingeniería Civil UDP (1.er y 2.º semestre), aunque sean de otra escuela.
// El CFG de ese bloque se deja en Formación General.
const PLAN_COMUN = new Set(["CBM-1000", "CBM-1001", "CBQ-1000", "CIT-1000", "FIC-1000", "CBM-1002", "CBM-1003", "CBF-1000", "CIT-1010"]);

function escuelaRamo(ctx: Ctx, r: Ramo): Escuela {
  const sigla = siglaRamo(ctx, r.id).toUpperCase();
  const id =
    PLAN_COMUN.has(sigla) || PLAN_COMUN.has((r.sigla ?? r.id).toUpperCase()) ? "pc"
    : sigla.startsWith("CIG") || /ingl[eé]s/i.test(r.nombre) ? "ing"
    : sigla.startsWith("CFG") ? "fg"
    : sigla.startsWith("CIT") ? "cit"
    : sigla.startsWith("CII") || sigla.startsWith("EII") ? "cii"
    : sigla.startsWith("CB") ? "cb"
    : "otro";
  return ESCUELAS.find((e) => e.id === id)!;
}

const ICONO: Record<EstadoRamo, string> = {
  aprobado: `<svg viewBox="0 0 12 12"><path d="M2.5 6.3l2.3 2.2 4.7-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  cursando: `<svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.2 1.6"/></svg>`,
  disponible: `<svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="2.6" fill="currentColor"/></svg>`,
  bloqueado: `<svg viewBox="0 0 12 12"><rect x="3" y="5.5" width="6" height="4.5" rx="1" fill="currentColor"/><path d="M4.4 5.5V4.2a1.6 1.6 0 013.2 0v1.3" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>`,
};

const ESTILO = `
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: #e9ebf3; }
body { font-family: "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif; color: #0e1121; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.hoja { width: 297mm; height: 210mm; padding: 9mm 10mm 8mm; background: #fff; overflow: hidden; position: relative; }
.contenido { display: flex; flex-direction: column; height: 100%; gap: 4.5mm; transform-origin: top left; }
.mono { font-family: "JetBrains Mono", ui-monospace, Menlo, monospace; }

/* Cabecera */
.cab { display: flex; align-items: flex-end; gap: 6mm; }
.titulo { flex: 1; min-width: 0; }
.eyebrow { display: flex; align-items: center; gap: 2mm; font-size: 7.5pt; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: var(--acento); }
.eyebrow::before { content: ""; width: 5mm; height: 1.4mm; border-radius: 1mm; background: var(--acento); }
h1 { font-size: 19pt; line-height: 1.1; font-weight: 800; letter-spacing: -.02em; margin-top: 1.2mm; }
.sub { font-size: 8.5pt; color: #5b6380; margin-top: .8mm; }
.sub b { color: #0e1121; font-weight: 700; }

.stats { display: flex; gap: 2.2mm; }
.stat { min-width: 21mm; padding: 2mm 3mm; border-radius: 2.6mm; background: #f4f5fb; border: .25mm solid #e3e6f0; }
.stat .k { font-size: 6.3pt; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #6b7290; }
.stat .v { font-size: 14pt; font-weight: 800; letter-spacing: -.02em; line-height: 1.15; font-variant-numeric: tabular-nums; }
.stat .v small { font-size: 7.5pt; font-weight: 600; color: #6b7290; letter-spacing: 0; }
.stat.hero { min-width: 46mm; background: var(--acento); border-color: var(--acento); color: #fff; }
.stat.hero .k, .stat.hero .v small { color: rgba(255,255,255,.78); }
.barra { height: 1.6mm; border-radius: 1mm; background: rgba(255,255,255,.28); margin-top: 1.4mm; overflow: hidden; display: flex; }
.barra i { display: block; height: 100%; }

/* Malla */
.malla { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); gap: 2mm; }
.col { display: grid; grid-template-rows: auto repeat(var(--filas), minmax(0, 1fr)); gap: 1.4mm; min-height: 0; }
.col-cab { padding: 0 .4mm 1mm; border-bottom: .35mm solid #e3e6f0; margin-bottom: .4mm; }
.col-cab .n { display: flex; align-items: center; gap: 1.2mm; font-size: 8pt; font-weight: 800; white-space: nowrap; }
.col-cab .n .cr { margin-left: auto; font-size: 6.3pt; font-weight: 600; color: #8a90a8; font-variant-numeric: tabular-nums; }
.col-cab .n .hoy { font-size: 5.4pt; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; background: var(--acento); color: #fff; padding: .25mm .9mm; border-radius: .8mm; }
.col.actual .col-cab { border-color: var(--acento); }
.col.actual .col-cab .n { color: var(--acento); }
.mini { height: 1mm; border-radius: .6mm; background: #eceef5; margin-top: .9mm; overflow: hidden; display: flex; }
.mini i { display: block; height: 100%; }

.ramo { position: relative; display: flex; flex-direction: column; gap: .5mm; padding: 1.3mm 1.5mm 1.2mm 2.5mm; border-radius: 1.8mm; border: .3mm solid #e3e6f0; background: #fff; overflow: hidden; min-height: 0; }
.ramo .franja { position: absolute; inset: 0 auto 0 0; width: .9mm; }
.ramo .top { display: flex; align-items: center; gap: 1mm; }
.ramo .sigla { font-size: 5.6pt; font-weight: 600; color: #6b7290; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ramo .ico { margin-left: auto; width: 2.6mm; height: 2.6mm; flex-shrink: 0; display: grid; place-items: center; }
.ramo .ico svg { width: 100%; height: 100%; }
.ramo .nom { font-size: 6.6pt; line-height: 1.2; font-weight: 700; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.ramo .pie { margin-top: auto; display: flex; align-items: center; gap: 1mm; font-size: 5.6pt; color: #6b7290; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ramo .tag { font-weight: 700; padding: .1mm .8mm; border-radius: .6mm; background: rgba(8,115,79,.12); color: #08734f; }
.ramo .nota { margin-left: auto; font-weight: 800; font-size: 6.6pt; color: #0e1121; }
.ramo .nota.mal { color: #c02f2f; }
.ramo .crit { position: absolute; right: 1mm; bottom: 1mm; min-width: 3mm; height: 3mm; padding: 0 .6mm; border-radius: 1.5mm; background: #d83a3a; color: #fff; font-size: 5.4pt; font-weight: 800; display: grid; place-items: center; }
.ramo.critico { box-shadow: 0 0 0 .45mm #d83a3a; border-color: #d83a3a; }

.ramo.aprobado { background: #e7f5ef; border-color: #bfe3d3; }
.ramo.aprobado .ico { color: #08734f; }
.ramo.cursando { background: #e8f0fb; border-color: #b7cdee; }
.ramo.cursando .ico { color: #245fb5; }
.ramo.disponible { border-color: var(--acento); border-width: .4mm; }
.ramo.disponible .ico { color: var(--acento); }
.ramo.bloqueado { background: #f6f7fa; border-style: dashed; border-color: #d6d9e4; }
.ramo.bloqueado .nom { color: #7b8199; font-weight: 600; }
.ramo.bloqueado .ico { color: #b0b5c7; }
.ramo.bloqueado .franja { opacity: .45; }

/* Pie */
.pie-hoja { display: flex; align-items: center; gap: 4mm; font-size: 6.6pt; color: #5b6380; }
.ley { display: flex; flex-wrap: wrap; align-items: center; gap: 1.2mm 3.4mm; }
.ley span { display: inline-flex; align-items: center; gap: 1.2mm; font-weight: 600; }
.ley .sw { width: 3mm; height: 3mm; border-radius: .8mm; border: .3mm solid; }
.ley .bar { width: .9mm; height: 3mm; border-radius: .5mm; }
.ley .sep { width: .3mm; height: 3.4mm; background: #dde1ec; }
.firma { margin-left: auto; text-align: right; white-space: nowrap; color: #8a90a8; }
.firma b { color: #5b6380; }

/* Ahorro de tinta: sin rellenos, el estado se lee por borde e ícono */
.tinta .stat.hero { background: #fff; color: #0e1121; border: .4mm solid #0e1121; }
.tinta .stat.hero .k, .tinta .stat.hero .v small { color: #5b6380; }
.tinta .barra { background: #eceef5; }
.tinta .stat { background: #fff; }
.tinta .ramo.aprobado, .tinta .ramo.cursando, .tinta .ramo.bloqueado { background: #fff; }
.tinta .ramo.aprobado { background: #f1f2f5; border-color: #9aa0b4; }
.tinta .ramo.aprobado .ico { color: #0e1121; }
.tinta .ramo.cursando { border-style: dashed; border-color: #0e1121; }
.tinta .ramo.cursando .ico { color: #0e1121; }
.tinta .ramo .tag { background: none; color: #0e1121; padding: 0; }

@media screen { body { padding: 0; } .hoja { box-shadow: 0 2px 12px rgba(14,17,33,.12); } }
@media print { html, body { background: #fff; } .hoja { box-shadow: none; } }
`;

// Escala el contenido si no cabe en la hoja (mallas muy largas o nombres extensos).
const AJUSTE = `
(function () {
  function ajustar() {
    var hoja = document.querySelector(".hoja"), c = document.querySelector(".contenido");
    if (!hoja || !c) return;
    c.style.transform = ""; c.style.width = ""; c.style.height = "";
    var disp = hoja.clientHeight - parseFloat(getComputedStyle(hoja).paddingTop) - parseFloat(getComputedStyle(hoja).paddingBottom);
    var s = 1;
    for (var i = 0; i < 4; i++) {
      var alto = c.scrollHeight;
      if (alto <= disp + 1) break;
      s = s * disp / alto;
      c.style.width = (100 / s) + "%"; c.style.height = (100 / s) + "%"; c.style.transform = "scale(" + s + ")";
    }
  }
  window.addEventListener("load", ajustar);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(ajustar);
  ajustar();
})();
`;

interface DatosMalla {
  titulo: string;
  html: string;
}

export function construirMallaPDF(ctx: Ctx, o: OpcionesExportar): DatosMalla {
  const { cur, st } = ctx;
  const apr = aprobadosSet(ctx);
  const estados: Record<string, EstadoRamo> = {};
  cur.ramos.forEach((r) => (estados[r.id] = estadoRamo(ctx, r.id, apr)));
  const critica = o.rutaCritica ? rutaCritica(cur, idsPendientes(ctx)) : [];
  const acento = o.ahorroTinta ? "#0e1121" : "#5b47f0";

  // Columnas: semestres y requisitos extra (inglés, etc.).
  const cols: { titulo: string; semestre: number; ramos: Ramo[] }[] = [];
  for (let s = 1; s <= cur.semestresObjetivo; s++) cols.push({ titulo: `Semestre ${s}`, semestre: s, ramos: cur.ramos.filter((r) => r.semestre === s) });
  const extra = cur.ramos.filter((r) => r.semestre === 0 || r.semestre > cur.semestresObjetivo);
  if (extra.length) cols.push({ titulo: "Requisitos", semestre: 0, ramos: extra });
  const visibles = cols.filter((c) => c.ramos.length);
  const filas = Math.max(1, ...visibles.map((c) => c.ramos.length));

  const tarjeta = (r: Ramo) => {
    const e = estados[r.id];
    const info = e === "aprobado" ? infoAprobacion(ctx, r.id) : null;
    const nota = o.notas ? notaRamo(ctx, r.id) : null;
    const paso = critica.indexOf(r.id) + 1;
    const tag = o.semestreAprobacion && info ? `<span class="tag">${esc(info.etiqueta)}</span>` : "";
    const notaHTML = nota !== null ? `<span class="nota${nota < NOTA_APROB ? " mal" : ""}">${fmtNota(nota)}</span>` : "";
    return `<div class="ramo ${e}${paso ? " critico" : ""}">
      ${o.tipos ? `<span class="franja" style="background:${escuelaRamo(ctx, r).color}"></span>` : ""}
      <div class="top">${o.siglas ? `<span class="sigla mono">${esc(siglaRamo(ctx, r.id))}</span>` : ""}<span class="ico">${ICONO[e]}</span></div>
      <div class="nom">${esc(nombreRamo(ctx, r.id))}</div>
      <div class="pie"><span>${r.creditos} cr.</span>${tag}${paso ? "" : notaHTML}</div>
      ${paso ? `<span class="crit">${paso}</span>` : ""}
    </div>`;
  };

  const columnas = visibles
    .map((c) => {
      const total = c.ramos.reduce((s, r) => s + r.creditos, 0);
      const hecho = c.ramos.filter((r) => estados[r.id] === "aprobado").reduce((s, r) => s + r.creditos, 0);
      const curs = c.ramos.filter((r) => estados[r.id] === "cursando").reduce((s, r) => s + r.creditos, 0);
      const mini = o.progresoSemestre && total > 0
        ? `<div class="mini"><i style="width:${(hecho / total) * 100}%;background:${o.ahorroTinta ? "#0e1121" : "#1baf7a"}"></i><i style="width:${(curs / total) * 100}%;background:${o.ahorroTinta ? "#8a90a8" : "#5ea2f2"}"></i></div>`
        : "";
      const actual = c.semestre > 0 && c.semestre === st.semestreActual;
      return `<section class="col${actual ? " actual" : ""}">
        <div class="col-cab"><div class="n">${c.semestre ? `S${c.semestre}` : "Req."}${actual ? `<span class="hoy">Actual</span>` : ""}<span class="cr">${total} cr.</span></div>${mini}</div>
        ${c.ramos.map(tarjeta).join("")}
      </section>`;
    })
    .join("");

  // Resumen
  const cred = resumenCreditos(ctx);
  const pct = cred.total > 0 ? Math.min(100, (cred.avance / cred.total) * 100) : 0;
  const pctCurs = cred.total > 0 ? Math.min(100 - pct, (cred.cursando / cred.total) * 100) : 0;
  const ppa = calcularPPA(ctx).ppa;
  const cuenta = (e: EstadoRamo) => cur.ramos.filter((r) => estados[r.id] === e && !(e === "aprobado" && esEximido(ctx, r.id))).length;
  const aprobados = cuenta("aprobado");
  const totalRamos = cur.ramos.filter((r) => !esEximido(ctx, r.id)).length;
  const stats = o.resumen
    ? `<div class="stats">
        <div class="stat hero"><div class="k">Avance de la carrera</div><div class="v">${Math.round(pct)}%<small> · ${cred.avance} de ${cred.total} créditos</small></div>
          <div class="barra"><i style="width:${pct}%;background:${o.ahorroTinta ? "#0e1121" : "#fff"}"></i><i style="width:${pctCurs}%;background:${o.ahorroTinta ? "#8a90a8" : "rgba(255,255,255,.5)"}"></i></div></div>
        <div class="stat"><div class="k">Ramos aprobados</div><div class="v">${aprobados}<small>/${totalRamos}</small></div></div>
        <div class="stat"><div class="k">Cursando</div><div class="v">${cuenta("cursando")}<small> ramos</small></div></div>
        <div class="stat"><div class="k">Puedo tomar</div><div class="v">${cuenta("disponible")}<small> ramos</small></div></div>
        ${ppa !== null ? `<div class="stat"><div class="k">PPA</div><div class="v">${fmtNota(ppa, 2)}</div></div>` : ""}
        ${o.rutaCritica && critica.length ? `<div class="stat"><div class="k">Mín. para egresar</div><div class="v">${critica.length}<small> sem.</small></div></div>` : ""}
      </div>`
    : "";

  // Leyenda
  const sw = (e: EstadoRamo, txt: string) => {
    const t = o.ahorroTinta;
    const estilo: Record<EstadoRamo, string> = {
      aprobado: t ? "border-color:#9aa0b4;background:#f1f2f5" : "border-color:#bfe3d3;background:#e7f5ef",
      cursando: t ? "border-color:#0e1121;border-style:dashed;background:#fff" : "border-color:#b7cdee;background:#e8f0fb",
      disponible: `border-color:${acento};background:#fff`,
      bloqueado: "border-color:#d6d9e4;border-style:dashed;background:#f6f7fa",
    };
    return `<span><i class="sw" style="${estilo[e]}"></i>${txt}</span>`;
  };
  const usadas = new Set(cur.ramos.map((r) => escuelaRamo(ctx, r).id));
  const tiposLey = o.tipos
    ? ESCUELAS.filter((e) => usadas.has(e.id))
        .map((e) => `<span><i class="bar" style="background:${e.color}"></i>${esc(e.nombre)}</span>`)
        .join("")
    : "";
  const fecha = new Date().toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric" });
  const leyenda = `<div class="ley">${sw("aprobado", "Aprobado")}${sw("cursando", "Cursando")}${sw("disponible", "Puedo tomar")}${sw("bloqueado", "Bloqueado")}${
    critica.length ? `<span><i class="sw" style="border-color:#d83a3a;border-width:.5mm;background:#fff"></i>Ruta crítica</span>` : ""
  }${tiposLey ? `<i class="sep"></i>${tiposLey}` : ""}</div>`;

  const nombre = o.nombre.trim();
  const malla = cur.malla;
  const titulo = nombre ? `Avance curricular · ${nombre}` : "Avance curricular";
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&family=JetBrains+Mono:wght@600&display=swap" rel="stylesheet">
<style>${ESTILO}</style></head>
<body><div class="hoja${o.ahorroTinta ? " tinta" : ""}" style="--acento:${acento};--cols:${visibles.length};--filas:${filas}"><div class="contenido">
  <header class="cab">
    <div class="titulo">
      <div class="eyebrow">Avance curricular</div>
      <h1>${esc(nombre || malla.carrera)}</h1>
      <div class="sub">${nombre ? `<b>${esc(malla.carrera)}</b> · ` : ""}${esc(malla.universidad)} · Cursando el <b>semestre ${st.semestreActual}</b></div>
    </div>
    ${stats}
  </header>
  <main class="malla">${columnas}</main>
  <footer class="pie-hoja">${leyenda}<div class="firma"><b>${fecha}</b> · Documento de orientación, no es un certificado oficial.</div></footer>
</div></div><script>${AJUSTE}<\/script></body></html>`;
  return { titulo, html };
}
