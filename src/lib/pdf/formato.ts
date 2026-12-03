/** Formatos de texto para los impresos (es-MX). Puros y sin zona horaria: reciben AAAA-MM-DD. */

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
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function partes(fecha: string): { anio: number; mes: number; dia: number } {
  const m = ISO.exec(fecha);
  if (!m) throw new Error(`Fecha inválida (se esperaba AAAA-MM-DD): ${fecha}`);
  return { anio: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) };
}

/** Suma días naturales a una fecha AAAA-MM-DD. */
export function sumarDias(fecha: string, dias: number): string {
  const { anio, mes, dia } = partes(fecha);
  return new Date(Date.UTC(anio, mes - 1, dia + dias)).toISOString().slice(0, 10);
}

/** "27/11" */
export function fechaCorta(fecha: string): string {
  const { mes, dia } = partes(fecha);
  return `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
}

/** "27/11/2026" */
export function fechaNumerica(fecha: string): string {
  return `${fechaCorta(fecha)}/${partes(fecha).anio}`;
}

/** "viernes 27 de noviembre de 2026" */
export function fechaLarga(fecha: string): string {
  const { anio, mes, dia } = partes(fecha);
  const semana = DIAS[new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay()];
  return `${semana} ${dia} de ${MESES[mes - 1]} de ${anio}`;
}

/**
 * Título de la bitácora que corre de las 07:00 de `fecha` a las 06:59 del día
 * siguiente: "Bitácora del 27 al 28 de noviembre de 2026", y al cruzar mes o
 * año, "del 30 de noviembre al 1 de diciembre de 2026" o
 * "del 31 de diciembre de 2026 al 1 de enero de 2027".
 */
export function tituloBitacora(fecha: string): string {
  const a = partes(fecha);
  const b = partes(sumarDias(fecha, 1));
  if (a.anio !== b.anio) {
    return `Bitácora del ${a.dia} de ${MESES[a.mes - 1]} de ${a.anio} al ${b.dia} de ${MESES[b.mes - 1]} de ${b.anio}`;
  }
  if (a.mes !== b.mes) {
    return `Bitácora del ${a.dia} de ${MESES[a.mes - 1]} al ${b.dia} de ${MESES[b.mes - 1]} de ${b.anio}`;
  }
  return `Bitácora del ${a.dia} al ${b.dia} de ${MESES[b.mes - 1]} de ${b.anio}`;
}

/** Separador de miles de México: 142000 → "142,000"; 9.25 → "9.25". */
export function numero(valor: number, decimales?: number): string {
  const texto = decimales === undefined ? String(valor) : valor.toFixed(decimales);
  const [entero, fraccion] = texto.split(".");
  const conComas = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraccion ? `${conComas}.${fraccion}` : conComas;
}

/** Porcentaje entero: (6, 24) → "25 %". Sin total, "—". */
export function porcentaje(parte: number, total: number | null | undefined): string {
  if (!total) return "—";
  return `${Math.round((parte / total) * 100)} %`;
}
