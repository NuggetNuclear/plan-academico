// Puente entre la oferta académica (Excel UDP) y la malla / avance del estudiante en Notas.
import { aprobadosSet, estadoRamo, nombreRamo, siglaRamo, type Ctx, type EstadoRamo } from "../academic";
import { evaluarReglaPractica, evaluarReglaTitulacion } from "../curriculum";
import { cierrePracticaVeranoDe, generarPlanes } from "../planner";
import { claveCodigo, grupoLibre, mapaMalla } from "../../importar/udp";
import type { OfertaAcademica, RamoOferta } from "./types";

export type EstadoOferta = EstadoRamo | "electivo" | "externo";

export interface InfoRamoOferta {
  estado: EstadoOferta;
  /** ID del ramo equivalente en la malla antigua (ej. CBM-1000 para CBM1100), si existe. */
  mallaId?: string;
  semestreMalla?: number;
  /** Etiqueta corta del badge. */
  etiqueta: string;
  /** Motivo de bloqueo o detalle de regla (prerrequisitos, práctica, titulación). */
  detalle?: string;
  /** true si corresponde a una vía de titulación (CIT4011–CIT4014). */
  esTitulacion?: boolean;
  /** true si es un electivo profesional (CIT33xx / CIT34xx). */
  esElectivo?: boolean;
  areaElectivo?: "Informática" | "Telecomunicaciones";
  /** true si el ramo está bloqueado y solo puede tomarse vía levantamiento (Condicional). */
  puedeSerCondicional?: boolean;
}

export function analizarRamoEnMalla(ctx: Ctx, ramoOferta: RamoOferta, apr = aprobadosSet(ctx)): InfoRamoOferta {
  const mapa = mapaMalla(ctx.cur);
  const clave = claveCodigo(ramoOferta.codigo);

  // 1. Vías de titulación (CIT4011..CIT4014)
  const tit = ctx.cur.ramos.find((r) => r.viasTitulacion?.length);
  const via = tit?.viasTitulacion?.find((v) => claveCodigo(v.codigo) === clave);
  if (tit && via) {
    if (apr.has(tit.id)) {
      return { estado: "aprobado", mallaId: tit.id, semestreMalla: tit.semestre, etiqueta: "Aprobado", esTitulacion: true };
    }
    const ev = evaluarReglaTitulacion(ctx.cur, apr, via.codigo);
    if (ev.ok) {
      return {
        estado: "disponible",
        mallaId: tit.id,
        semestreMalla: tit.semestre,
        etiqueta: "Puedes inscribir",
        detalle:
          ev.faltan.length > 0
            ? `${via.nombre}: permite hasta ${via.maxPendientes} pendiente(s) en paralelo (debes ${ev.faltan.length}).`
            : `${via.nombre}: cumples con toda la malla hasta S10.`,
        esTitulacion: true,
      };
    }
    return {
      estado: "bloqueado",
      mallaId: tit.id,
      semestreMalla: tit.semestre,
      etiqueta: `Faltan ${ev.faltan.length} ramos`,
      detalle: `${via.nombre} permite máx. ${via.maxPendientes} ramo(s) pendiente(s) hasta S10; te faltan ${ev.faltan.length}.`,
      esTitulacion: true,
    };
  }

  // 2. Electivos profesionales (CIT33xx/CIT37xx Informática, CIT34xx/CIT38xx Telecomunicaciones, históricos o MCI)
  const codigosMalla = new Set(mapa.porCodigo.keys());
  const grupo = mapa.porCodigo.has(clave) ? null : grupoLibre(clave, "", ramoOferta.nombre, codigosMalla);
  if (grupo === "ELEC-INF" || grupo === "ELEC-TEL" || grupo === "ELEC") {
    const casillas = mapa.casillas[grupo];
    const libres = casillas.filter((id) => !apr.has(id));
    const mallaId = libres[0] ?? casillas[0];
    const semestreMalla = (mallaId ? ctx.cur.map[mallaId]?.semestre : undefined) ?? 9;
    if (grupo === "ELEC") {
      return {
        estado: "electivo",
        mallaId,
        semestreMalla,
        etiqueta: "Electivo",
        detalle: libres.length
          ? `Te quedan ${libres.length} casilla(s) de electivo profesional.`
          : "Ya completaste tus electivos profesionales.",
        esElectivo: true,
      };
    }
    const area = grupo === "ELEC-INF" ? "Informática" : "Telecomunicaciones";
    return {
      estado: "electivo",
      mallaId,
      semestreMalla,
      etiqueta: `Electivo ${grupo === "ELEC-INF" ? "FI" : "TIC"}`,
      detalle: libres.length
        ? `Te quedan ${libres.length} casilla(s) de electivo de ${area}.`
        : `Ya completaste tus electivos de ${area}.`,
      esElectivo: true,
      areaElectivo: area,
    };
  }

  // 3. Ramo directo o equivalente en la malla antigua
  const mallaId = mapa.porCodigo.get(clave);
  if (mallaId && ctx.cur.map[mallaId]) {
    const r = ctx.cur.map[mallaId];
    const est = estadoRamo(ctx, mallaId, apr);
    const practicasReqPendientes = r.req.filter(
      (reqId) => Boolean(ctx.cur.map[reqId]?.reglaPractica) && !apr.has(reqId),
    );
    const notasPracticas = practicasReqPendientes.map((reqId) => {
      const terminaDespuesFeb = cierrePracticaVeranoDe(ctx.st, reqId) === "febrero_o_despues";
      const nombrePrac = nombreRamo(ctx, reqId);
      return terminaDespuesFeb
        ? `Si haces ${nombrePrac} en verano, solo puedes tomar ${r.nombre} al semestre siguiente si la terminas dentro de febrero (informe ≤ 1 de marzo) y sin práctica condicional (marcaste término después de febrero, por lo que se desplaza al semestre posterior). Referencia basada en comunicado Prácticas EIT 2025-2 (confirma las fechas vigentes con la Escuela).`
        : `Si haces ${nombrePrac} en verano, solo puedes tomar ${r.nombre} al semestre siguiente si la terminas dentro de febrero (informe ≤ 1 de marzo) y sin práctica condicional. Referencia basada en comunicado Prácticas EIT 2025-2 (confirma las fechas vigentes con la Escuela).`;
    });
    const notaPracticaVerano = notasPracticas.length > 0 ? notasPracticas.join(" ") : undefined;

    if (est === "aprobado") {
      return { estado: "aprobado", mallaId, semestreMalla: r.semestre, etiqueta: "Aprobado" };
    }
    if (est === "cursando") {
      return {
        estado: "cursando",
        mallaId,
        semestreMalla: r.semestre,
        etiqueta: "Cursando",
        ...(notaPracticaVerano ? { detalle: notaPracticaVerano } : {}),
      };
    }
    if (est === "disponible") {
      let detalle: string | undefined;
      if (r.reglaPractica) {
        const ev = evaluarReglaPractica(r, apr);
        detalle = ev.deuda.length
          ? `Práctica con 1 ramo de deuda en paralelo: ${ev.deuda.map((id) => nombreRamo(ctx, id)).join(", ")}.`
          : `Cumples todos los requisitos hasta S${r.reglaPractica.hastaSemestre}.`;
      }
      if (notaPracticaVerano) {
        detalle = detalle ? `${detalle} ${notaPracticaVerano}` : notaPracticaVerano;
      }
      return { estado: "disponible", mallaId, semestreMalla: r.semestre, etiqueta: "Puedo tomar", detalle };
    }
    // Bloqueado: detallar qué prerrequisitos faltan
    let detalle: string;
    if (r.reglaPractica) {
      const ev = evaluarReglaPractica(r, apr);
      detalle = ev.bloqueanPorSinDeuda.length
        ? `Requiere aprobar ${ev.bloqueanPorSinDeuda.map((id) => nombreRamo(ctx, id)).join(", ")} (sin deuda).`
        : `Faltan ${ev.faltan.length} ramos hasta S${r.reglaPractica.hastaSemestre} (máx. ${r.reglaPractica.maxDeuda ?? 1} de deuda).`;
    } else {
      const faltan = r.req.filter((id) => !apr.has(id)).map((id) => `${siglaRamo(ctx, id)} (${nombreRamo(ctx, id)})`);
      detalle = `Falta aprobar: ${faltan.join(", ")}.`;
    }
    if (notaPracticaVerano) {
      detalle = `${detalle} ${notaPracticaVerano}`;
    }
    return {
      estado: "bloqueado",
      mallaId,
      semestreMalla: r.semestre,
      etiqueta: "Bloqueado",
      detalle,
      puedeSerCondicional: !r.reglaPractica,
    };
  }

  // 4. Ramo presente en la oferta pero no obligatorio en la malla antigua (ej. CII2002, PRI0001)
  return {
    estado: "externo",
    etiqueta: "Adicional",
    detalle: "Asignatura presente en la oferta académica (no figura como obligatoria en tu malla).",
  };
}

/**
 * Sugiere los códigos de la oferta correspondientes al próximo semestre planificado del estudiante
 * (usa el plan fijado si existe, o calcula el plan automático).
 */
export function codigosRecomendadosDelPlan(ctx: Ctx, oferta: OfertaAcademica): string[] {
  const mapa = mapaMalla(ctx.cur);
  // Invertir mapa: mallaId → código disponible en la oferta
  const ofertaPorClave = new Map(oferta.ramos.map((r) => [claveCodigo(r.codigo), r.codigo]));
  const mallaAOferta = new Map<string, string>();
  for (const [clave, mallaId] of mapa.porCodigo.entries()) {
    const cod = ofertaPorClave.get(clave);
    if (cod && !mallaAOferta.has(mallaId)) mallaAOferta.set(mallaId, cod);
  }

  let idsPlan: string[] = [];
  if (ctx.st.planFijado?.semestres.length) {
    const prox = ctx.st.planFijado.semestres.find((s) => s.tipo === "futuro") ?? ctx.st.planFijado.semestres[0];
    idsPlan = prox?.ids ?? [];
  } else {
    const plan = generarPlanes(ctx)[0];
    const prox = plan?.semestres.find((s) => s.tipo === "futuro") ?? plan?.semestres[0];
    idsPlan = prox?.ramos.map((r) => r.id) ?? [];
  }

  const codigos: string[] = [];
  const vistos = new Set<string>();
  for (const id of idsPlan) {
    const cod = mallaAOferta.get(id);
    if (cod && !vistos.has(cod)) {
      vistos.add(cod);
      codigos.push(cod);
    }
  }
  return codigos;
}
