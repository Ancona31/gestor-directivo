/**
 * Resumen de piso como tablero (propuesta A, aprobada por el jefe el 16 dic): reglas puras de lo
 * que se pinta arriba (avance de la guardia de 07:00 a 07:00, marcas de hora, mosaicos) y de la
 * pestaña de Quirófano que se abre primero. Sin reloj propio: el instante es el de la lectura
 * (`generado_en`), nunca la hora del aparato.
 */

import { causaConGrupo } from "../quirofano/causas";
import {
  diaEnFrase,
  diaProgramado,
  diasEntre,
  fechaDelDia,
  type DiaProgramado,
} from "./programacion";

const HORA = 3_600_000;

/** Qué tanto de la guardia (de `desde` a `hasta`) ha pasado en `instante`: de 0 a 1. */
export function fraccionDeGuardia(desde: string, hasta: string, instante: string): number {
  const d = Date.parse(desde);
  const h = Date.parse(hasta);
  const t = Date.parse(instante);
  if (!Number.isFinite(d) || !Number.isFinite(t)) return 0;
  const fin = Number.isFinite(h) && h > d ? h : d + 24 * HORA;
  return Math.min(1, Math.max(0, (t - d) / (fin - d)));
}

/**
 * Las marcas de la regla de la guardia: `pasos + 1` instantes repartidos de `desde` a `hasta`
 * (de fábrica, cada 6 h: 07 · 13 · 19 · 01 · 07). La hora se escribe en la pantalla con la zona del
 * servicio; aquí solo se dice dónde va cada una.
 */
export function marcasDeGuardia(
  desde: string,
  hasta: string,
  pasos = 4,
): { fraccion: number; iso: string }[] {
  const d = Date.parse(desde);
  const h = Date.parse(hasta);
  if (!Number.isFinite(d)) return [];
  const fin = Number.isFinite(h) && h > d ? h : d + 24 * HORA;
  return Array.from({ length: pasos + 1 }, (_, i) => ({
    fraccion: i / pasos,
    iso: new Date(d + ((fin - d) * i) / pasos).toISOString(),
  }));
}

/**
 * Los sucesos de la guardia (ingresos y egresos) sobre la regla: solo los que caen dentro de la
 * guardia y ya ocurrieron a la hora de la lectura, en orden.
 */
export function sucesosEnLaRegla<T extends { en: string }>(
  sucesos: readonly T[],
  desde: string,
  hasta: string,
  instante: string,
): (T & { fraccion: number })[] {
  const d = Date.parse(desde);
  const t = Date.parse(instante);
  return sucesos
    .filter((s) => {
      const x = Date.parse(s.en);
      return Number.isFinite(x) && x >= d && (!Number.isFinite(t) || x <= t);
    })
    .map((s) => ({ ...s, fraccion: fraccionDeGuardia(desde, hasta, s.en) }))
    .filter((s) => s.fraccion <= 1)
    .sort((a, b) => a.fraccion - b.fraccion);
}

/** Las pestañas de Quirófano, en el orden de la maqueta. */
export const PESTANAS_QUIROFANO = ["manana", "programados", "listos", "les-falta"] as const;
export type PestanaQuirofano = (typeof PESTANAS_QUIROFANO)[number];

/**
 * La pestaña que se abre al entrar: la primera con algo urgente (nada rojo se queda detrás de una
 * pestaña cerrada sin que se note); si no hay, la primera que tiene algo; si todas están vacías,
 * «Mañana».
 */
export function pestanaInicial(
  p: readonly { clave: PestanaQuirofano; rojo: boolean; vacia: boolean }[],
): PestanaQuirofano {
  return (p.find((x) => x.rojo) ?? p.find((x) => !x.vacia) ?? p[0])?.clave ?? "manana";
}

/** «312 · 322 · 326 y 2 más»: las camas de una fila de Salidas, en una línea corta. */
export function camasEnLinea(camas: readonly (string | null)[], max = 4): string {
  const c = camas.map((x) => x ?? "s/c");
  if (c.length <= max) return c.join(" · ");
  return `${c.slice(0, max).join(" · ")} y ${c.length - max} más`;
}

/**
 * La ocupación del mosaico: el porcentaje (si la base dio camas) y «carga/camas». Si la base no dio
 * camas censables, solo la cifra de pacientes.
 */
export function ocupacionCompacta(o: {
  carga: number;
  camas: number | null;
  porcentaje: number | null;
}): { porcentaje: number | null; detalle: string } {
  if (!o.camas) return { porcentaje: null, detalle: o.carga === 1 ? "paciente" : "pacientes" };
  const pct =
    o.porcentaje !== null && Number.isFinite(o.porcentaje)
      ? Math.round(o.porcentaje)
      : Math.round((o.carga / o.camas) * 100);
  return { porcentaje: pct, detalle: `${o.carga}/${o.camas}` };
}

// ── Cirugías suspendidas o canceladas (Quirófano, 0940) en el bloque de Quirófano ──────────────

/**
 * Una cirugía de Piso que se suspendió o canceló (`public.cirugia_suspensiones`, sin anular), con
 * el día quirúrgico que tenía. Suspender o cancelar libera su programación y la cirugía deja de
 * estar «programada»: sin esto, salía de «Programados» y de «Preparar para mañana» sin rastro. La
 * suspendida es la MISMA cirugía (se reprograma sin recapturar); la cancelada ya no se opera.
 */
export interface SuspensionDelPiso {
  suspensionId: string;
  cirugiaId: string;
  estanciaId: string;
  tipo: "suspendida" | "cancelada";
  /** Día quirúrgico que tenía (AAAA-MM-DD). */
  fecha: string;
  cama: string | null;
  nombre: string;
  procedimiento: string | null;
  /** Clave de la causa oficial (`falta_insumos`…). */
  causa: string;
  /** Nota libre de quien la registró. */
  detalle: string | null;
  /** Lo que falta para reprogramar (suspendida). */
  queFalta: string | null;
  /** Quién la registró (si su nombre se puede leer). */
  por: string | null;
  registradaEn: string;
  /** Ya reprogramada (solo una suspendida): el día de su programación nueva, viva. */
  reprogramadaPara: string | null;
}

/** «Material · falta de insumos · Llega el lunes · falta: placa DCP»: la causa oficial y la nota. */
export function motivoDeSuspension(
  s: Pick<SuspensionDelPiso, "causa" | "detalle" | "queFalta">,
): string {
  return [
    causaConGrupo(s.causa) ?? s.causa,
    s.detalle?.trim() || null,
    s.queFalta?.trim() ? `falta: ${s.queFalta.trim()}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** «→ reprogramada para mañana» (nada si aún no se reprograma o se canceló). */
export function textoReprogramada(
  s: Pick<SuspensionDelPiso, "tipo" | "reprogramadaPara">,
  hoy: string,
): string | null {
  if (s.tipo !== "suspendida" || !s.reprogramadaPara) return null;
  return `→ reprogramada para ${diaEnFrase(s.reprogramadaPara, hoy)}`;
}

const porCama = (a: SuspensionDelPiso, b: SuspensionDelPiso) =>
  (a.cama ?? "~").localeCompare(b.cama ?? "~", "es", { numeric: true }) ||
  a.nombre.localeCompare(b.nombre, "es") ||
  a.registradaEn.localeCompare(b.registradaEn);

/**
 * Junta a los días de «Programados» las cirugías de ese día que se suspendieron o cancelaron (de
 * hoy en adelante): si el día ya está, se agregan en `suspendidas`; si todas se suspendieron, el
 * día aparece solo con ellas. El total sigue siendo el de las programadas (vigentes).
 */
export function programadosConSuspendidas(
  programados: { total: number; dias: readonly DiaProgramado[] },
  suspensiones: readonly SuspensionDelPiso[],
  ahora: string,
  zona?: string | null,
): { total: number; dias: DiaProgramado[] } {
  const hoy = fechaDelDia(new Date(ahora), zona);
  const porFecha = new Map<string, SuspensionDelPiso[]>();
  const vistas = new Set<string>();
  for (const s of suspensiones) {
    if (vistas.has(s.suspensionId) || diasEntre(hoy, s.fecha) < 0) continue;
    vistas.add(s.suspensionId);
    porFecha.set(s.fecha, [...(porFecha.get(s.fecha) ?? []), s]);
  }
  if (porFecha.size === 0) return { total: programados.total, dias: [...programados.dias] };
  const dias = programados.dias.map((d) => {
    const sus = porFecha.get(d.fecha);
    porFecha.delete(d.fecha);
    return sus ? { ...d, suspendidas: [...sus].sort(porCama) } : d;
  });
  for (const [fecha, sus] of porFecha)
    dias.push({ ...diaProgramado(fecha, hoy, []), suspendidas: [...sus].sort(porCama) });
  return { total: programados.total, dias: dias.sort((a, b) => a.fecha.localeCompare(b.fecha)) };
}

/**
 * La línea del día cuando algo se suspendió o canceló: «3 programadas · 1 suspendida · 1
 * cancelada» («Ninguna vigente · 2 suspendidas» si no queda ninguna). Nula si no hay suspendidas.
 */
export function cuentaDelDia(d: Pick<DiaProgramado, "pacientes" | "suspendidas">): string | null {
  const sus = d.suspendidas ?? [];
  if (sus.length === 0) return null;
  const n = d.pacientes.length;
  const suspendidas = sus.filter((s) => s.tipo === "suspendida").length;
  const canceladas = sus.length - suspendidas;
  return [
    n === 0 ? "Ninguna vigente" : n === 1 ? "1 programada" : `${n} programadas`,
    suspendidas ? (suspendidas === 1 ? "1 suspendida" : `${suspendidas} suspendidas`) : null,
    canceladas ? (canceladas === 1 ? "1 cancelada" : `${canceladas} canceladas`) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface AvisoSuspension {
  suspensionId: string;
  estanciaId: string;
  tipo: SuspensionDelPiso["tipo"];
  /** «Se suspendió la cirugía de la 302 (hoy)». */
  titulo: string;
  /** El motivo (`motivoDeSuspension`). */
  motivo: string;
  /** «Se suspendió la cirugía de la 302 (hoy): Material · falta de insumos». */
  texto: string;
}

/**
 * Los avisos de «Requiere atención»: cirugías de hoy o de mañana que se suspendieron o cancelaron
 * hoy (el día de calendario de la lectura o la guardia en curso, desde `desdeGuardia`). La más
 * reciente primero.
 */
export function avisosDeSuspension(
  suspensiones: readonly SuspensionDelPiso[],
  ahora: string,
  desdeGuardia: string | null,
  zona?: string | null,
): AvisoSuspension[] {
  const hoy = fechaDelDia(new Date(ahora), zona);
  const desde = desdeGuardia ? Date.parse(desdeGuardia) : Number.NaN;
  const vistas = new Set<string>();
  return suspensiones
    .filter((s) => {
      if (vistas.has(s.suspensionId)) return false;
      vistas.add(s.suspensionId);
      const d = diasEntre(hoy, s.fecha);
      if (d !== 0 && d !== 1) return false;
      const t = Date.parse(s.registradaEn);
      if (!Number.isFinite(t)) return false;
      return fechaDelDia(new Date(t), zona) === hoy || (Number.isFinite(desde) && t >= desde);
    })
    .sort((a, b) => b.registradaEn.localeCompare(a.registradaEn))
    .map((s) => {
      const lugar = s.cama ? `la ${s.cama}` : s.nombre;
      const titulo = `Se ${s.tipo === "suspendida" ? "suspendió" : "canceló"} la cirugía de ${lugar} (${diaEnFrase(s.fecha, hoy)})`;
      const motivo = motivoDeSuspension(s);
      return {
        suspensionId: s.suspensionId,
        estanciaId: s.estanciaId,
        tipo: s.tipo,
        titulo,
        motivo,
        texto: `${titulo}: ${motivo}`,
      };
    });
}
