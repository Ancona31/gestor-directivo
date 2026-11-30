/**
 * Antigüedad de los pendientes (docs/decisiones/2026-11-30-historial-de-pendientes.md,
 * "Radiografías y antigüedad"): cuánto lleva uno sin completarse y cuánto tardó uno hecho.
 * ÚNICA función de formato para la ficha, el detalle, el historial y Hoy en el piso. Pura (los
 * instantes entran como ISO o Date) y probada en antiguedad.test.ts. Las fechas exactas se dan en
 * la zona de Mérida, como el resto del piso.
 *
 *   menos de 1 minuto  → "menos de 1 min"
 *   1–59 minutos       → "12 min"
 *   1–23 horas         → "3 h"            (horas completas)
 *   1 día o más        → "1 día", "2 días" (días completos de 24 h)
 */

const ZONA = "America/Merida";
const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

const instante = (x: string | Date) => (typeof x === "string" ? Date.parse(x) : x.getTime());

/** Duración entre dos instantes, en la escala más grande que cabe ("3 h", "2 días"). */
export function duracionCorta(desde: string | Date, hasta: string | Date): string {
  const ms = Math.max(0, instante(hasta) - instante(desde));
  if (!Number.isFinite(ms)) return "";
  if (ms < MIN) return "menos de 1 min";
  if (ms < HORA) return `${Math.floor(ms / MIN)} min`;
  if (ms < DIA) return `${Math.floor(ms / HORA)} h`;
  const d = Math.floor(ms / DIA);
  return d === 1 ? "1 día" : `${d} días`;
}

/** Cuánto lleva un pendiente abierto: "hace 3 h". */
export function haceCuanto(desde: string | Date, ahora: string | Date = new Date()): string {
  const t = duracionCorta(desde, ahora);
  return t === "menos de 1 min" ? "hace un momento" : `hace ${t}`;
}

/** Cuánto tardó uno hecho: "tardó 2 días". */
export function cuantoTardo(creado: string | Date, cerrado: string | Date): string {
  return `tardó ${duracionCorta(creado, cerrado)}`;
}

/** Fecha y hora exactas en Mérida: "30 nov 2026, 14:05". */
export function fechaHoraMerida(iso: string | Date): string {
  const d = new Date(instante(iso));
  const fecha = d
    .toLocaleDateString("es-MX", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: ZONA,
    })
    .replace(".", "");
  const hora = d.toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: ZONA,
  });
  return `${fecha}, ${hora}`;
}
