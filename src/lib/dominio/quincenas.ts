import { fechaMerida } from "./fechas";

/** Primera quincena: días 1–15. Segunda: del 16 al último día del mes. */
export interface Quincena {
  anio: number;
  /** 1–12 */
  mes: number;
  numero: 1 | 2;
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function aISO(anio: number, mes: number, dia: number): string {
  return new Date(Date.UTC(anio, mes - 1, dia)).toISOString().slice(0, 10);
}

function ultimoDia(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/** Quincena de una fecha AAAA-MM-DD, o de un instante según la fecha de Mérida. */
export function quincenaDe(fecha: string | Date): Quincena {
  const texto = typeof fecha === "string" ? fecha : fechaMerida(fecha);
  const m = ISO.exec(texto);
  if (!m) throw new Error(`Fecha inválida (se esperaba AAAA-MM-DD): ${texto}`);
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > ultimoDia(anio, mes)) {
    throw new Error(`Fecha inexistente: ${texto}`);
  }
  return { anio, mes, numero: dia <= 15 ? 1 : 2 };
}

export function quincenaSiguiente(q: Quincena): Quincena {
  if (q.numero === 1) return { ...q, numero: 2 };
  return q.mes === 12
    ? { anio: q.anio + 1, mes: 1, numero: 1 }
    : { anio: q.anio, mes: q.mes + 1, numero: 1 };
}

export function quincenaAnterior(q: Quincena): Quincena {
  if (q.numero === 2) return { ...q, numero: 1 };
  return q.mes === 1
    ? { anio: q.anio - 1, mes: 12, numero: 2 }
    : { anio: q.anio, mes: q.mes - 1, numero: 2 };
}

/** Primer día de la quincena (AAAA-MM-DD). */
export function inicioQuincena(q: Quincena): string {
  return aISO(q.anio, q.mes, q.numero === 1 ? 1 : 16);
}

/** Último día de la quincena, inclusive (AAAA-MM-DD). */
export function finQuincena(q: Quincena): string {
  return aISO(q.anio, q.mes, q.numero === 1 ? 15 : ultimoDia(q.anio, q.mes));
}

/** Clave estable y ordenable, p. ej. "2026-02-Q2". */
export function claveQuincena(q: Quincena): string {
  return `${q.anio}-${String(q.mes).padStart(2, "0")}-Q${q.numero}`;
}
