/** Mérida no tiene horario de verano: UTC−6 fijo todo el año. */
export const ZONA_HORARIA = "America/Merida";
const DESFASE_MS = 6 * 60 * 60 * 1000;
const HORA_CORTE = 7;

function partesMerida(instante: Date) {
  const local = new Date(instante.getTime() - DESFASE_MS);
  return {
    anio: local.getUTCFullYear(),
    mes: local.getUTCMonth(),
    dia: local.getUTCDate(),
    hora: local.getUTCHours(),
  };
}

function aISO(anio: number, mes: number, dia: number): string {
  return new Date(Date.UTC(anio, mes, dia)).toISOString().slice(0, 10);
}

/** Fecha de calendario (AAAA-MM-DD) en Mérida para un instante. */
export function fechaMerida(instante: Date): string {
  const { anio, mes, dia } = partesMerida(instante);
  return aISO(anio, mes, dia);
}

/**
 * Día de bitácora al que pertenece un instante. La bitácora "del día X al X+1"
 * cubre de las 07:00 de X a las 06:59 de X+1 (hora de Mérida).
 */
export function fechaBitacora(instante: Date): string {
  const { anio, mes, dia, hora } = partesMerida(instante);
  return aISO(anio, mes, hora < HORA_CORTE ? dia - 1 : dia);
}

/** Días naturales transcurridos entre dos instantes, por fecha de Mérida. */
export function diasNaturales(desde: Date, hasta: Date): number {
  const a = Date.parse(fechaMerida(desde));
  const b = Date.parse(fechaMerida(hasta));
  return Math.round((b - a) / 86_400_000);
}

/** Fecha y hora legibles en Mérida, p. ej. "28/11/2026 04:12". */
export function fechaHoraMerida(instante: Date): string {
  const local = new Date(instante.getTime() - DESFASE_MS);
  const dos = (n: number) => String(n).padStart(2, "0");
  return (
    `${dos(local.getUTCDate())}/${dos(local.getUTCMonth() + 1)}/${local.getUTCFullYear()} ` +
    `${dos(local.getUTCHours())}:${dos(local.getUTCMinutes())}`
  );
}

/**
 * Hora de pared de Mérida de un instante, sin desfase: "AAAA-MM-DDTHH:MM:SS".
 * Es la forma en que la interfaz pinta horas sin depender de la zona del
 * navegador.
 */
export function paredMerida(instante: Date): string {
  return new Date(instante.getTime() - DESFASE_MS).toISOString().slice(0, 19);
}

const FORMATOS_PARED = new Map<string, Intl.DateTimeFormat>();

/**
 * Hora de pared de un instante en una zona IANA dada (la de la unidad, que manda la base):
 * "AAAA-MM-DDTHH:MM:SS". Sin zona (o con una que el navegador no conoce), la de fábrica
 * (`ZONA_HORARIA`). Respeta el horario de verano de la zona, si lo tiene.
 */
export function paredEnZona(instante: Date, zona?: string | null): string {
  const clave = zona || ZONA_HORARIA;
  let formato = FORMATOS_PARED.get(clave);
  if (!formato) {
    try {
      formato = new Intl.DateTimeFormat("en-CA", {
        timeZone: clave,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      });
    } catch {
      return paredMerida(instante);
    }
    FORMATOS_PARED.set(clave, formato);
  }
  const p = Object.fromEntries(formato.formatToParts(instante).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

/** ¿Es una zona IANA que este aparato conoce? (`paredEnZona`, sin ella, usa la de fábrica). */
export function conoceZona(zona: string | null | undefined): zona is string {
  if (!zona) return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

/** Fecha de calendario (AAAA-MM-DD) de un instante en la zona de la unidad. */
export function fechaEnZona(instante: Date, zona?: string | null): string {
  return paredEnZona(instante, zona).slice(0, 10);
}

/**
 * Inverso de `paredMerida`: una hora de pared de Mérida ("AAAA-MM-DDTHH:MM",
 * con segundos, o "AAAA-MM-DD" para la medianoche) al instante que le
 * corresponde.
 */
export function instanteDesdeParedMerida(pared: string): Date {
  const normal =
    pared.length === 10 ? `${pared}T00:00:00` : pared.length === 16 ? `${pared}:00` : pared;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(normal)) {
    throw new Error(`Hora de pared inválida: "${pared}"`);
  }
  return new Date(Date.parse(`${normal}Z`) + DESFASE_MS);
}
