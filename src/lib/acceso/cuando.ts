import { diasNaturalesEn, fechaEn, paredEn } from "@/lib/dominio/fechas";

/**
 * Cuándo pasó algo, como lo escriben las pantallas de Acceso, en la hora del hospital. La zona es la
 * de su unidad: la de la sesión en el servidor y `useZona()` en un componente.
 */

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «16 dic». */
export function diaYMes(iso: string, zona: string): string {
  const [, m, d] = fechaEn(new Date(iso), zona).split("-").map(Number);
  return `${d} ${MESES[m - 1]}`;
}

/** «10:42». */
export function horaDe(iso: string, zona: string): string {
  return paredEn(new Date(iso), zona).slice(11, 16);
}

/** «1 dic 07:12». */
export function diaYHora(iso: string, zona: string): string {
  return `${diaYMes(iso, zona)} ${horaDe(iso, zona)}`;
}

/** «hoy», «ayer» o null si fue otro día. */
export function hoyOAyer(iso: string, ahora: Date, zona: string): "hoy" | "ayer" | null {
  const dias = diasNaturalesEn(new Date(iso), ahora, zona);
  return dias === 0 ? "hoy" : dias === 1 ? "ayer" : null;
}

/** «hoy 07:12», «ayer 19:05» o «28 nov 07:12». */
export function cuandoPaso(iso: string, ahora: Date, zona: string): string {
  return `${hoyOAyer(iso, ahora, zona) ?? diaYMes(iso, zona)} ${horaDe(iso, zona)}`;
}

/** «Domingo 29 nov · 13:40»: la fecha del encabezado de Jefatura. */
export function fechaDelEncabezado(ahora: Date, zona: string): string {
  const texto = (formato: Intl.DateTimeFormatOptions) =>
    ahora.toLocaleDateString("es-MX", { ...formato, timeZone: zona });
  const dia = texto({ weekday: "long" });
  const fecha = texto({ day: "numeric", month: "short" }).replace(".", "");
  return `${dia.charAt(0).toUpperCase()}${dia.slice(1)} ${fecha} · ${horaDe(ahora.toISOString(), zona)}`;
}
