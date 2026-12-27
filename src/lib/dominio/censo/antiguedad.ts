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
 *
 * La antigüedad se mide desde el NACIMIENTO del pendiente (`nacio_en`, 0141), que la base hereda
 * al reabrir (deshacer, valoración anulada, volver a pedirlo enseguida): nunca vuelve a cero.
 * `pasaDelUmbral` es la ÚNICA regla de "pendiente antiguo" (alerta de 72 h, configurable por el
 * jefe): la usan el tablero del jefe, la vista completa, la ficha y Hoy en el piso.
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
  return fechaHoraExactas(iso, ZONA);
}

/** Lo mismo en la zona del hospital. */
export function fechaHoraExactas(iso: string | Date, zona: string): string {
  const d = new Date(instante(iso));
  const fecha = d
    .toLocaleDateString("es-MX", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: zona,
    })
    .replace(".", "");
  const hora = d.toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: zona,
  });
  return `${fecha}, ${hora}`;
}

/** Umbral de fábrica de la alerta de pendientes antiguos (banderas.censo.alerta_pendiente_horas). */
export const UMBRAL_ANTIGUEDAD_FABRICA = 72;

/** Horas sin resolver desde el nacimiento (puede ser fraccionaria; nunca negativa). */
export function horasSinResolver(nacio: string | Date, ahora: string | Date = new Date()): number {
  const ms = instante(ahora) - instante(nacio);
  return Number.isFinite(ms) ? Math.max(0, ms) / HORA : 0;
}

/**
 * ¿El pendiente abierto pasa del umbral? Estrictamente MÁS de `umbralHoras` desde su nacimiento
 * ("más de 72 h"): a las 72 h justas todavía no. Un umbral inválido usa el de fábrica.
 */
export function pasaDelUmbral(
  nacio: string | Date | null | undefined,
  umbralHoras: number = UMBRAL_ANTIGUEDAD_FABRICA,
  ahora: string | Date = new Date(),
): boolean {
  if (!nacio) return false;
  const umbral =
    Number.isFinite(umbralHoras) && umbralHoras > 0 ? umbralHoras : UMBRAL_ANTIGUEDAD_FABRICA;
  return instante(ahora) - instante(nacio) > umbral * HORA;
}

/** "72 h" · "48 h" · "7 días": el umbral dicho corto (días si es múltiplo de 24 y ≥ 4 días). */
export function textoUmbral(horas: number): string {
  if (horas >= 96 && horas % 24 === 0) return `${horas / 24} días`;
  return `${horas} h`;
}
