/**
 * Fechas de calendario de Quirófano («AAAA-MM-DD», sin hora ni zona). Aritmética pura en UTC: el
 * resultado no depende de la zona del navegador ni de la hora del día. La zona de la unidad solo
 * entra al convertir un instante en fecha (`paredEnZona` de `../fechas`), y eso lo hace quien llama.
 */

const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

export const MESES = [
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
] as const;

/** Domingo = 0, como `Date#getUTCDay`. */
export const DIAS_SEMANA = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
] as const;

export const DIAS_SEMANA_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as const;

function partes(fecha: string): [number, number, number] {
  const m = FECHA.exec(fecha);
  if (!m) throw new Error(`Fecha inválida: "${fecha}"`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function aUtc(fecha: string): number {
  const [a, m, d] = partes(fecha);
  return Date.UTC(a, m - 1, d);
}

function deUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** ¿Es una fecha válida «AAAA-MM-DD»? (rechaza 2026-02-30). */
export function esFecha(valor: string): boolean {
  if (!FECHA.test(valor)) return false;
  return deUtc(aUtc(valor)) === valor;
}

export function fechaDe(anio: number, mes: number, dia: number): string {
  return deUtc(Date.UTC(anio, mes - 1, dia));
}

export function sumarDias(fecha: string, dias: number): string {
  return deUtc(aUtc(fecha) + dias * 86_400_000);
}

/**
 * Suma meses de calendario. Si el día no existe en el mes de llegada, se queda en el último día de
 * ese mes (31 de agosto + 6 meses = 28 o 29 de febrero): una vigencia nunca se alarga de más.
 */
export function sumarMeses(fecha: string, meses: number): string {
  const [a, m, d] = partes(fecha);
  const total = a * 12 + (m - 1) + meses;
  const anio = Math.floor(total / 12);
  const mes = total - anio * 12 + 1;
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return fechaDe(anio, mes, Math.min(d, ultimo));
}

/** Días naturales de `desde` a `hasta` (negativo si `hasta` es antes). */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aUtc(hasta) - aUtc(desde)) / 86_400_000);
}

/** 0 = domingo … 6 = sábado. */
export function diaSemana(fecha: string): number {
  return new Date(aUtc(fecha)).getUTCDay();
}

/** 1 = lunes … 7 = domingo (ISO). */
export function diaSemanaIso(fecha: string): number {
  return ((diaSemana(fecha) + 6) % 7) + 1;
}

export function esFinDeSemana(fecha: string): boolean {
  const d = diaSemana(fecha);
  return d === 0 || d === 6;
}

/** El lunes de la semana de la fecha. */
export function lunesDe(fecha: string): string {
  return sumarDias(fecha, 1 - diaSemanaIso(fecha));
}

/** El primer día del mes de la fecha. */
export function inicioDeMes(fecha: string): string {
  return `${fecha.slice(0, 8)}01`;
}

/** «jueves 3 de diciembre». */
export function fechaLarga(fecha: string): string {
  const [, m, d] = partes(fecha);
  return `${DIAS_SEMANA[diaSemana(fecha)]} ${d} de ${MESES[m - 1]}`;
}

/** «3 de diciembre». */
export function fechaDiaMes(fecha: string): string {
  const [, m, d] = partes(fecha);
  return `${d} de ${MESES[m - 1]}`;
}

/** «jue 3 dic». */
export function fechaCorta(fecha: string): string {
  const [, m, d] = partes(fecha);
  return `${DIAS_SEMANA_CORTOS[diaSemana(fecha)]} ${d} ${MESES[m - 1].slice(0, 3)}`;
}

/** «Diciembre 2026». */
export function tituloMes(fecha: string): string {
  const [a, m] = partes(fecha);
  return `${mayuscula(MESES[m - 1])} ${a}`;
}

/** «Semana del 14 al 20 de diciembre» o «Semana del 28 de diciembre al 3 de enero». */
export function tituloSemana(fecha: string): string {
  const a = lunesDe(fecha);
  const b = sumarDias(a, 6);
  const [, ma, da] = partes(a);
  const [, mb, db] = partes(b);
  return ma === mb
    ? `Semana del ${da} al ${db} de ${MESES[mb - 1]}`
    : `Semana del ${fechaDiaMes(a)} al ${fechaDiaMes(b)}`;
}

export function mayuscula(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Las fechas que cubre la huella en vivo de «Mi servicio»: la semana del día o, en Mes, su cuadrícula. */
export function rangoDeMiServicio(vista: string, dia: string): { desde: string; hasta: string } {
  const lunes = lunesDe(dia);
  return vista === "mes"
    ? { desde: [lunes, inicioDeMes(dia)].sort()[0], hasta: sumarDias(inicioDeMes(dia), 41) }
    : { desde: lunes, hasta: sumarDias(lunes, 6) };
}
