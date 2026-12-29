// Exportación del horario generado: texto de paquetes, calendario .ics e impresión PDF.
import { abrirImpresion, escaparHTML } from "../../lib/imprimir";
import { BLOQUES_UDP, DIAS_SEMANA, type DiaSemana, type SeccionOferta } from "./types";

const OFFSET_DIA: Record<DiaSemana, number> = { LU: 0, MA: 1, MI: 2, JU: 3, VI: 4, SA: 5 };
const HORA_BLOQUE = Object.fromEntries(BLOQUES_UDP.map((b) => [b.id, b]));

/** Texto limpio listo para copiar y pegar durante la toma de ramos UDP. */
export function textoPaquetesParaCopiar(secciones: SeccionOferta[], periodo: string): string {
  const totalCr = secciones.reduce((s, x) => s + x.creditos, 0);
  const lineas = [
    `Horario UDP (${periodo}) · ${secciones.length} ramos · ${totalCr} créditos`,
    "─".repeat(52),
    ...secciones.map(
      (s) =>
        `${s.codigo} · ${s.nombre} | ${s.seccion} | Paquete: ${s.paquete}${s.profesor ? ` | Prof. ${s.profesor}` : ""}`,
    ),
  ];
  return lineas.join("\n");
}

function escaparICS(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

function proximoLunes(): Date {
  const hoy = new Date();
  const dia = hoy.getDay(); // 0=Dom .. 6=Sab
  const diff = (8 - dia) % 7 || 7;
  const lunes = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + diff);
  return lunes;
}

function fmtFechaICS(d: Date, hhmm: string): string {
  const [hh, mm] = hhmm.split(":");
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${hh}${mm}00`;
}

/** Genera contenido iCalendar (.ics) con recurrencia semanal de 16 semanas. */
export function generarHorarioICS(secciones: SeccionOferta[], periodo: string): string {
  const lunes = proximoLunes();
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const lineas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Notas Planner//Horarios UDP//ES",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:Horario ${escaparICS(periodo)}`,
  ];

  secciones.forEach((sec) => {
    sec.bloques.forEach((ev, idx) => {
      const b = HORA_BLOQUE[ev.bloque];
      if (!b) return;
      const fecha = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + OFFSET_DIA[ev.dia]);
      const uid = `horario-${sec.paquete}-${ev.dia}-${ev.bloque}-${idx}@notas-planner`;
      const desc = [`Paquete: ${sec.paquete}`, sec.seccion, ev.descripcion, ev.profesor ? `Prof. ${ev.profesor}` : ""]
        .filter(Boolean)
        .join(" · ");
      lineas.push(
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${fmtFechaICS(fecha, b.inicio)}`,
        `DTEND:${fmtFechaICS(fecha, b.fin)}`,
        "RRULE:FREQ=WEEKLY;COUNT=16",
        `SUMMARY:${escaparICS(`${sec.codigo} ${sec.nombre} (${ev.descripcion})`)}`,
        `DESCRIPTION:${escaparICS(desc)}`,
        `LOCATION:${escaparICS(sec.sede)}`,
        "END:VEVENT",
      );
    });
  });

  lineas.push("END:VCALENDAR");
  return lineas.join("\r\n");
}

export function descargarHorarioICS(secciones: SeccionOferta[], periodo: string): void {
  const blob = new Blob([generarHorarioICS(secciones, periodo)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `horario-${periodo.replace(/[^a-z0-9-]+/gi, "-").toLowerCase()}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Abre la vista de impresión / guardar PDF con grilla semanal y tabla de paquetes. */
export function imprimirHorario(secciones: SeccionOferta[], periodo: string, carrera: string): void {
  const tieneSabado = secciones.some((s) => s.bloques.some((b) => b.dia === "SA"));
  const dias = DIAS_SEMANA.filter((d) => d.id !== "SA" || tieneSabado);
  const mapa = new Map<string, { sec: SeccionOferta; desc: string }[]>();
  secciones.forEach((sec) => {
    sec.bloques.forEach((ev) => {
      const k = `${ev.dia}-${ev.bloque}`;
      const arr = mapa.get(k) ?? [];
      arr.push({ sec, desc: ev.descripcion });
      mapa.set(k, arr);
    });
  });

  const filasGrilla = BLOQUES_UDP.map((b) => {
    const celdas = dias
      .map((d) => {
        const items = mapa.get(`${d.id}-${b.id}`) ?? [];
        if (!items.length) return "<td></td>";
        const html = items
          .map(
            ({ sec, desc }) =>
              `<div><strong>${escaparHTML(sec.codigo)}</strong> · ${escaparHTML(sec.seccion)}<br/><span style="font-size:10px;color:#555">${escaparHTML(sec.nombre)} (${escaparHTML(desc)})</span></div>`,
          )
          .join("");
        return `<td style="background:#f4f3fc">${html}</td>`;
      })
      .join("");
    return `<tr><td class="mono"><strong>${b.id}</strong><br/><span style="font-size:10px;color:#555">${b.rango}</span></td>${celdas}</tr>`;
  }).join("");

  const filasResumen = secciones
    .map(
      (s) =>
        `<tr><td class="mono">${escaparHTML(s.paquete)}</td><td><strong>${escaparHTML(s.codigo)}</strong> · ${escaparHTML(s.nombre)}</td><td>${escaparHTML(s.seccion)}</td><td>${escaparHTML(s.profesor || "Por definir")}</td><td class="num">${s.creditos}</td></tr>`,
    )
    .join("");
  const totalCr = secciones.reduce((a, s) => a + s.creditos, 0);

  const cuerpo = `
    <h2>Grilla semanal</h2>
    <table>
      <tr><th style="width:92px">Bloque</th>${dias.map((d) => `<th>${d.nombre}</th>`).join("")}</tr>
      ${filasGrilla}
    </table>
    <h2>Paquetes para toma de ramos</h2>
    <table>
      <tr><th style="width:120px">Paquete</th><th>Asignatura</th><th style="width:90px">Sección</th><th>Profesor</th><th style="width:60px">Créd.</th></tr>
      ${filasResumen}
      <tr class="total"><td colspan="4">Total créditos</td><td class="num">${totalCr}</td></tr>
    </table>
  `;
  abrirImpresion(`Horario ${periodo}`, `${carrera} · UDP`, cuerpo);
}
