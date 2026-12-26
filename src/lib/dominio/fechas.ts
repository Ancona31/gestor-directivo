/**
 * La hora de cada hospital. Todo lo que enseñe o guarde una hora usa los ayudantes de esta primera
 * parte, que piden la zona IANA de la unidad y respetan su horario de verano. La zona sale de la
 * sesión en el servidor (`zonaHoraria`) y de `useZona()` en un componente; no hay una por omisión.
 * Con una zona vacía o desconocida, lanzan.
 */

/** Hora del corte de la guardia (pared de la unidad): va de las 07:00 a las 07:00. */
export const HORA_CORTE_GUARDIA = "07:00";

const FORMATOS_PARED = new Map<string, Intl.DateTimeFormat>();

function formatoDe(zona: string): Intl.DateTimeFormat {
  let formato = FORMATOS_PARED.get(zona);
  if (!formato) {
    // Sin esto, Intl tomaría en silencio la zona del aparato.
    if (!zona) throw new RangeError("Falta la zona horaria de la unidad");
    formato = new Intl.DateTimeFormat("en-CA", {
      timeZone: zona,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    FORMATOS_PARED.set(zona, formato);
  }
  return formato;
}

/** Hora de pared de un instante: "AAAA-MM-DDTHH:MM:SS". */
export function paredEn(instante: Date, zona: string): string {
  const p = Object.fromEntries(
    formatoDe(zona)
      .formatToParts(instante)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

/** Fecha de calendario (AAAA-MM-DD) de un instante; con `new Date()`, el «hoy» de la unidad. */
export function fechaEn(instante: Date, zona: string): string {
  return paredEn(instante, zona).slice(0, 10);
}

/** Fecha y hora legibles, p. ej. "28/11/2026 04:12". */
export function fechaHoraEn(instante: Date, zona: string): string {
  const pared = paredEn(instante, zona);
  return `${pared.slice(8, 10)}/${pared.slice(5, 7)}/${pared.slice(0, 4)} ${pared.slice(11, 16)}`;
}

/** Días naturales transcurridos entre dos instantes, por el calendario de la unidad. */
export function diasNaturalesEn(desde: Date, hasta: Date, zona: string): number {
  return Math.round(
    (Date.parse(fechaEn(hasta, zona)) - Date.parse(fechaEn(desde, zona))) / 86_400_000,
  );
}

/**
 * Inverso de `paredEn`: el instante de una hora de pared ("AAAA-MM-DDTHH:MM", con segundos, o
 * "AAAA-MM-DD" para la medianoche). Es lo que se guarda cuando alguien teclea una hora. Al adelantar
 * el reloj, una hora que no existió pasa a la siguiente (02:30 → 03:30); al atrasarlo, de la que
 * ocurre dos veces se toma la primera.
 */
export function instanteDesdePared(pared: string, zona: string): Date {
  const objetivo = Date.parse(`${paredCompleta(pared)}Z`);
  let t = objetivo;
  // El desfase se busca con la propia zona: dos vueltas bastan aun con horario de verano.
  for (let i = 0; i < 3; i++) {
    const vista = Date.parse(`${paredEn(new Date(t), zona)}Z`);
    if (vista === objetivo) break;
    t += objetivo - vista;
  }
  return new Date(t);
}

/**
 * Día de guardia (AAAA-MM-DD) de un instante: se nombra por la fecha en que empieza, así que lo de
 * las 03:00 del día 5 es del 4. En la base, app.dia_de_guardia_de.
 */
export function diaDeGuardiaEn(instante: Date, zona: string): string {
  const pared = paredEn(instante, zona);
  const fecha = pared.slice(0, 10);
  if (pared.slice(11, 16) >= HORA_CORTE_GUARDIA) return fecha;
  return new Date(Date.parse(fecha) - 86_400_000).toISOString().slice(0, 10);
}

/** Una hora de pared con sus segundos; lanza si no tiene la forma. */
function paredCompleta(pared: string): string {
  const normal =
    pared.length === 10 ? `${pared}T00:00:00` : pared.length === 16 ? `${pared}:00` : pared;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(normal)) {
    throw new Error(`Hora de pared inválida: "${pared}"`);
  }
  return normal;
}

// ── De zona fija: se borran cuando cada módulo pase a los de arriba ─────────────────────────────
// scripts/verificar-aislamiento.mjs congela sus usos: ni uno nuevo.

/**
 * Mérida no tiene horario de verano: UTC−6 fijo todo el año.
 * @deprecated La zona es la de la unidad: `zonaHoraria` de la sesión o `useZona()`.
 */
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

/**
 * Fecha de calendario (AAAA-MM-DD) en Mérida para un instante.
 * @deprecated Usa `fechaEn(instante, zona)`.
 */
export function fechaMerida(instante: Date): string {
  const { anio, mes, dia } = partesMerida(instante);
  return aISO(anio, mes, dia);
}

/**
 * Día de bitácora al que pertenece un instante. La bitácora "del día X al X+1"
 * cubre de las 07:00 de X a las 06:59 de X+1 (hora de Mérida).
 * @deprecated Usa `diaDeGuardiaEn(instante, zona)`.
 */
export function fechaBitacora(instante: Date): string {
  const { anio, mes, dia, hora } = partesMerida(instante);
  return aISO(anio, mes, hora < HORA_CORTE ? dia - 1 : dia);
}

/**
 * Días naturales transcurridos entre dos instantes, por fecha de Mérida.
 * @deprecated Usa `diasNaturalesEn(desde, hasta, zona)`.
 */
export function diasNaturales(desde: Date, hasta: Date): number {
  const a = Date.parse(fechaMerida(desde));
  const b = Date.parse(fechaMerida(hasta));
  return Math.round((b - a) / 86_400_000);
}

/**
 * Fecha y hora legibles en Mérida, p. ej. "28/11/2026 04:12".
 * @deprecated Usa `fechaHoraEn(instante, zona)`.
 */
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
 * @deprecated Usa `paredEn(instante, zona)`.
 */
export function paredMerida(instante: Date): string {
  return new Date(instante.getTime() - DESFASE_MS).toISOString().slice(0, 19);
}

/**
 * La zona dada o, sin zona (o con una que el navegador no conoce), la de fábrica.
 * @deprecated Pide la zona como obligatoria.
 */
export function zonaODeFabrica(zona?: string | null): string {
  try {
    formatoDe(zona ?? "");
    return zona as string;
  } catch {
    return ZONA_HORARIA;
  }
}

/**
 * Hora de pared de un instante en una zona IANA dada (la de la unidad, que manda la base):
 * "AAAA-MM-DDTHH:MM:SS". Sin zona (o con una que el navegador no conoce), la de fábrica
 * (`ZONA_HORARIA`). Respeta el horario de verano de la zona, si lo tiene.
 * @deprecated Usa `paredEn(instante, zona)`, que no supone una zona.
 */
export function paredEnZona(instante: Date, zona?: string | null): string {
  return paredEn(instante, zonaODeFabrica(zona));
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
 * @deprecated Usa `instanteDesdePared(pared, zona)`.
 */
export function instanteDesdeParedMerida(pared: string): Date {
  return new Date(Date.parse(`${paredCompleta(pared)}Z`) + DESFASE_MS);
}
