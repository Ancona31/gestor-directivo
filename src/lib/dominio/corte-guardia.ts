/**
 * Corte de guardia (Ángel, 4 dic): la guardia va de las 07:00 a las 07:00 en la zona de la UNIDAD.
 * Gemela en SQL (0580): app.dia_de_guardia_de, app.inicio_de_guardia y app.recien_ingresado_hasta,
 * que reciben el servicio. Mismos casos en `corte-guardia.test.ts` y en
 * supabase/tests/580_recien_ingresado_y_guardia.sql.
 *
 * - Día de guardia: se nombra por la fecha en que empieza; lo de las 03:00 del día 5 es del 4.
 * - «Recién ingresado»: desde que la guardia lo ingresa, lo que resta de ese día de guardia MÁS
 *   todo el día de guardia siguiente. «Si un paciente ingresa el día 4 a las 5 de la tarde, su
 *   recién ingresado va a durar lo que resta del día 4, el día 5, y cuando sea el día 6 [07:00] ya
 *   no va a ser recién ingresado.» Es una marca derivada: convive con el estado real.
 * - «Ingresos nuevos»: los que entraron en el día de guardia anterior al de ahora; los entrega la
 *   guardia anterior («el censo del día 5 muestra las cirugías realizadas el día 4; con los
 *   ingresos debe pasar lo mismo»).
 * - El cuadro «Cómo va la guardia» se reinicia con la ENTREGA, no a las 07:00: pasado el corte y sin
 *   entrega, muestra la guardia pasada; la de A se cierra sola cuando el relevo pasa al de B.
 *
 * Sin zona (o con una que el aparato no conoce), la de fábrica (`ZONA_HORARIA`).
 */
import { paredEnZona } from "./fechas";

/** La hora del corte de la guardia (pared de la unidad). */
export const HORA_CORTE_GUARDIA = "07:00";

const HORA = 3_600_000;

/** Suma días a una fecha AAAA-MM-DD (calendario, sin zona). */
function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const aFecha = (x: string | Date): Date => (typeof x === "string" ? new Date(x) : x);

/** Día de guardia (AAAA-MM-DD) de un instante en la zona de la unidad. */
export function diaDeGuardiaEn(instante: string | Date, zona?: string | null): string {
  const pared = paredEnZona(aFecha(instante), zona);
  const fecha = pared.slice(0, 10);
  return pared.slice(11, 16) < HORA_CORTE_GUARDIA ? sumarDias(fecha, -1) : fecha;
}

/**
 * El instante de una hora de pared («HH:MM») de una fecha en la zona de la unidad. Se busca el
 * desfase con la propia zona (dos vueltas bastan aun con horario de verano).
 */
export function instanteDePared(fecha: string, hhmm: string, zona?: string | null): Date {
  const objetivo = Date.parse(`${fecha}T${hhmm}:00Z`);
  let t = objetivo;
  for (let i = 0; i < 3; i++) {
    const pared = Date.parse(`${paredEnZona(new Date(t), zona)}Z`);
    if (pared === objetivo) break;
    t += objetivo - pared;
  }
  return new Date(t);
}

/** Las 07:00 (zona de la unidad) con que empieza el día de guardia `dia`. */
export function inicioDeGuardia(dia: string, zona?: string | null): Date {
  return instanteDePared(dia, HORA_CORTE_GUARDIA, zona);
}

export interface TramoDeGuardia {
  /** Día de guardia (AAAA-MM-DD). */
  dia: string;
  desde: Date;
  hasta: Date;
}

/** El día de guardia que contiene al instante (de 07:00 a 07:00). */
export function guardiaDe(instante: string | Date, zona?: string | null): TramoDeGuardia {
  const dia = diaDeGuardiaEn(instante, zona);
  return {
    dia,
    desde: inicioDeGuardia(dia, zona),
    hasta: inicioDeGuardia(sumarDias(dia, 1), zona),
  };
}

/** El día de guardia anterior al del instante: de ahí salen los «Ingresos nuevos». */
export function guardiaAnterior(ahora: string | Date, zona?: string | null): TramoDeGuardia {
  const dia = sumarDias(diaDeGuardiaEn(ahora, zona), -1);
  return {
    dia,
    desde: inicioDeGuardia(dia, zona),
    hasta: inicioDeGuardia(sumarDias(dia, 1), zona),
  };
}

/** «jueves 3»: un día de guardia (AAAA-MM-DD, ya es la fecha de la unidad: sin zona). */
export function textoDiaDeGuardia(dia: string): string {
  return new Date(`${dia}T12:00:00Z`).toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** El día siguiente (AAAA-MM-DD). */
export const diaSiguiente = (dia: string): string => sumarDias(dia, 1);

/** Hasta cuándo es «Recién ingresado»: las 07:00 del segundo día de guardia después del ingreso. */
export function recienIngresadoHasta(ingresoEn: string | Date, zona?: string | null): Date {
  return inicioDeGuardia(sumarDias(diaDeGuardiaEn(ingresoEn, zona), 2), zona);
}

/** ¿Lleva la marca «Recién ingresado» en este instante? */
export function esRecienIngresado(
  ingresoEn: string | Date,
  ahora: string | Date,
  zona?: string | null,
): boolean {
  const t = aFecha(ahora).getTime();
  return t >= aFecha(ingresoEn).getTime() && t < recienIngresadoHasta(ingresoEn, zona).getTime();
}

/** ¿Es de los «Ingresos nuevos» que entrega la guardia anterior? */
export function esIngresoNuevo(
  ingresoEn: string | Date,
  ahora: string | Date,
  zona?: string | null,
): boolean {
  const g = guardiaAnterior(ahora, zona);
  const t = aFecha(ingresoEn).getTime();
  return t >= g.desde.getTime() && t < g.hasta.getTime();
}

// ── El cuadro «Cómo va la guardia» ─────────────────────────────────────────────

/** Lo que dice la base de la entrega del relevo de ahora (app.estado_entrega, 0581). */
export interface EntregaParaElCuadro {
  /** Las 07:00 del día del relevo (el corte). */
  corte_en?: string | null;
  /** Hasta cuándo se puede cerrar (el fin del relevo; a esa hora se cierra sola como no entregada). */
  limite?: string | null;
  /** Ya se cerró (por la guardia o la dio por entregada el jefe). */
  cerrada: unknown | null;
  /** Con guardias y residentes configurados: corre el flujo completo (nota roja). */
  con_residentes?: boolean;
}

export type CuadroDeLaGuardia =
  /** La guardia en curso, con lo acumulado desde sus 07:00. */
  | { muestra: "en_curso" }
  /**
   * La guardia pasada, congelada en su corte, hasta que se entregue (o el jefe la cierre, o se
   * cierre sola). `nota`: «sin_entregar» (roja, para todos) o «manual» (sin residentes: la cierra
   * el jefe, sin nota roja).
   */
  | { muestra: "pasada"; nota: "sin_entregar" | "manual" };

/**
 * Qué guardia muestra el cuadro: pasado el corte de las 07:00 y sin entrega (y antes de que se
 * cierre sola al pasar el relevo), la pasada; si no, la que va. Nunca dos atrasadas: el relevo de
 * ahora es uno solo.
 */
export function cuadroDeLaGuardia(
  e: EntregaParaElCuadro | null | undefined,
  ahora: string | Date,
): CuadroDeLaGuardia {
  if (!e?.corte_en || e.cerrada) return { muestra: "en_curso" };
  const t = aFecha(ahora).getTime();
  const corte = Date.parse(e.corte_en);
  const fin = e.limite ? Date.parse(e.limite) : corte + 12 * HORA;
  if (!Number.isFinite(corte) || t < corte || t > fin) return { muestra: "en_curso" };
  return { muestra: "pasada", nota: e.con_residentes === false ? "manual" : "sin_entregar" };
}
