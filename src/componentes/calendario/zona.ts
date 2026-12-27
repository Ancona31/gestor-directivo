/**
 * ÚNICO punto de conversión de zona horaria del calendario.
 *
 * Contrato:
 * - Hacia dentro, los eventos con hora llegan como INSTANTES ISO con zona
 *   (los `timestamptz` de la base: "2026-12-01T14:00:00Z" o "…-06:00"). Los
 *   de todo el día llegan como fecha del hospital "AAAA-MM-DD".
 * - Siempre se pinta la hora del hospital (la `zona` que da `useReloj`), sin
 *   importar la del navegador.
 * - Hacia fuera, los callbacks devuelven instantes ISO en UTC ("…Z") para lo
 *   que tiene hora, y fechas del hospital "AAAA-MM-DD" para lo de todo el día.
 *
 * Mecanismo: FullCalendar corre con `timeZone: "UTC"` y recibe la hora de
 * pared del hospital como si fuera UTC. Sus `Date` traen entonces esa hora en
 * los campos UTC, y aquí se deshace el corrimiento con la misma zona.
 */

import { instanteDesdePared, paredEn } from "@/lib/dominio/fechas";

const CON_ZONA = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;
const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Zona que se le da a FullCalendar. No cambiar sin cambiar este archivo. */
export const ZONA_FULLCALENDAR = "UTC";

/**
 * Valor de un evento (como llega al componente) → cadena que FullCalendar
 * pinta en la hora del hospital. Lanza si un evento con hora llega sin zona: ese es
 * justo el error que corre las cirugías según el reloj del navegador.
 */
export function haciaCalendario(valor: string, todoElDia: boolean, zona: string): string {
  if (todoElDia) {
    if (!SOLO_FECHA.test(valor))
      throw new Error(`Evento de todo el día sin fecha AAAA-MM-DD: "${valor}"`);
    return valor;
  }
  if (!CON_ZONA.test(valor)) throw new Error(`Evento con hora sin zona horaria: "${valor}"`);
  const instante = new Date(valor);
  if (Number.isNaN(instante.getTime())) throw new Error(`Instante inválido: "${valor}"`);
  return paredEn(instante, zona);
}

/**
 * `Date` de FullCalendar (hora del hospital en campos UTC) → valor de salida:
 * fecha del hospital si es de todo el día; instante ISO UTC si tiene hora.
 */
export function desdeCalendario(fecha: Date, todoElDia: boolean, zona: string): string {
  const pared = fecha.toISOString().slice(0, 19);
  if (todoElDia) return pared.slice(0, 10);
  return instanteDesdePared(pared, zona).toISOString();
}

/** Fecha del hospital ("AAAA-MM-DD") de un `Date` de FullCalendar. */
export function fechaDesdeCalendario(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

/**
 * "Ahora" para FullCalendar: la hora de pared del hospital. Con `hoy`
 * fijo, esa fecha con la hora actual (para muestras y pruebas).
 */
export function ahoraCalendario(ahora: Date, zona: string, hoy?: string): string {
  const pared = paredEn(ahora, zona);
  return hoy ? `${hoy}${pared.slice(10)}` : pared;
}

/** Instante ISO UTC de una fecha y hora de pared del hospital (p. ej. inicio de un turno). */
export function instanteDeParedEn(fecha: string, hora: string, zona: string): string {
  return instanteDesdePared(`${fecha}T${hora}`, zona).toISOString();
}
