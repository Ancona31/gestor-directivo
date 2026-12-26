/**
 * Cuándo es la cirugía programada (Ángel, 3 dic: «dice ya cirugía programada, pero no dice fecha.
 * Eso es muy importante… para que sepamos cuánto tenemos de rango de error»). UNA sola función da
 * formato a la fecha en todas partes (siguiente paso de la ficha, chip de estado del censo y de la
 * entrega, línea de la ficha): «hoy», «mañana» o «jueves 3 de diciembre» (corto: «jue 3 dic»).
 *
 * Solo la fecha: el turno, el orden («primera hora») y la hora llegan con el módulo de Quirófano
 * (docs/especificacion/origen/quirurgico.md); ese módulo los agregará AQUÍ.
 *
 * «Hoy» y «mañana» con el calendario de la unidad (`fechaMerida`, src/lib/dominio/fechas.ts). Pura;
 * sin reloj propio: la hora llega en `ahora`.
 */
import { fechaEnZona } from "../fechas";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** AAAA-MM-DD de la fecha programada (acepta fecha sola o instante). */
function diaDe(fecha: string, zona?: string | null): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return fecha;
  const t = Date.parse(fecha);
  return Number.isNaN(t) ? null : fechaEnZona(new Date(t), zona);
}

/**
 * «hoy» · «mañana» · «jueves 3 de diciembre» (`corta`: «jue 3 dic»); null sin fecha válida.
 */
export function cuandoCirugia(
  fecha: string | null | undefined,
  ahora: Date,
  opciones: { corta?: boolean; zona?: string | null } = {},
): string | null {
  const dia = fecha ? diaDe(fecha, opciones.zona) : null;
  if (!dia) return null;
  const hoy = fechaEnZona(ahora, opciones.zona);
  const [a, m, d] = dia.split("-").map(Number);
  const fechaUTC = new Date(Date.UTC(a, m - 1, d));
  const [ha, hm, hd] = hoy.split("-").map(Number);
  const dias = Math.round((fechaUTC.getTime() - Date.UTC(ha, hm - 1, hd)) / 86_400_000);
  if (dias === 0) return "hoy";
  if (dias === 1) return "mañana";
  const nombre = DIAS[fechaUTC.getUTCDay()];
  const mes = MESES[m - 1];
  return opciones.corta
    ? `${nombre.slice(0, 3)} ${d} ${mes.slice(0, 3)}`
    : `${nombre} ${d} de ${mes}`;
}

/** «Cirugía programada · jueves 3 de diciembre» (sin fecha: «Cirugía programada»). */
export function textoCirugiaProgramada(
  fecha: string | null | undefined,
  ahora: Date,
  zona?: string | null,
): string {
  const cuando = cuandoCirugia(fecha, ahora, { zona });
  return cuando ? `Cirugía programada · ${cuando}` : "Cirugía programada";
}

/** El estado como se lee en chips y líneas: «Programado · mañana» si es programado con fecha. */
export function textoEstadoConFecha(
  etiqueta: string,
  estado: string,
  fecha: string | null | undefined,
  ahora: Date,
  corta = true,
  zona?: string | null,
): string {
  if (estado !== "programado") return etiqueta;
  const cuando = cuandoCirugia(fecha, ahora, { corta, zona });
  return cuando ? `${etiqueta} · ${cuando}` : etiqueta;
}
