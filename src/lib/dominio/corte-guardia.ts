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
 *   entrega, muestra la guardia pasada, para todos, hasta que se entregue (aunque sea tarde), la
 *   cierre el jefe o, a las 07:00 siguientes, le toque entregar a la que sigue (Ángel, 5 dic; 0592).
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

/** La guardia que se debe, como la da la base (app.estado_entrega → debe, 0592). */
export interface GuardiaQueSeDebe {
  /** Día del corte del relevo que se debe (AAAA-MM-DD). */
  corte: string;
  /** La guardia que la debe (la que entrega). */
  entrega?: { id: string; nombre: string } | null;
  recibe?: { id: string; nombre: string } | null;
  /** Las 07:00 del corte: desde ahí se debe. */
  desde: string;
  /** Las 07:00 siguientes: ahí queda «no entregada» y se debe la siguiente. */
  hasta: string;
  /** La hora de corte («a tiempo») de ese día. */
  limite?: string | null;
  /** Ya pasó la hora de corte: si la entregan, queda como tardía. */
  tarde?: boolean;
  /** Con guardias y residentes: corre el flujo completo (nota roja). Sin ellos, manual. */
  con_residentes?: boolean;
  /** Es el relevo que ve (y cierra) quien consulta. */
  es_la_mia?: boolean;
}

/** Lo que dice la base de la entrega (app.estado_entrega, 0581 y 0592). */
export interface EntregaParaElCuadro {
  /** La guardia que se debe; null o ausente si no se debe ninguna. */
  debe?: GuardiaQueSeDebe | null;
}

export type CuadroDeLaGuardia =
  /** La guardia en curso, con lo acumulado desde sus 07:00. */
  | { muestra: "en_curso" }
  /**
   * La guardia pasada, congelada en su corte, hasta que se entregue (aunque sea tarde), la cierre
   * el jefe o le toque entregar a la siguiente (07:00). `nota`: «sin_entregar» (roja, para todos)
   * o «manual» (sin residentes: la cierra el jefe, sin nota roja). `guardia`: su letra.
   */
  | {
      muestra: "pasada";
      nota: "sin_entregar" | "manual";
      guardia: string | null;
      /** Ya pasó la hora de corte: entregarla ahora es tardía. */
      tarde: boolean;
    };

/**
 * Qué guardia muestra el cuadro (Ángel, 5 dic): mientras la base diga que se debe una (de sus
 * 07:00 a las 07:00 siguientes), la pasada, para todos; si no, la que va. Lo de la guardia en curso
 * sigue acumulándose y aparece completo al entregarse. Nunca dos atrasadas: se debe una sola.
 */
export function cuadroDeLaGuardia(
  e: EntregaParaElCuadro | null | undefined,
  ahora: string | Date,
): CuadroDeLaGuardia {
  const d = e?.debe;
  if (!d?.desde) return { muestra: "en_curso" };
  const t = aFecha(ahora).getTime();
  const desde = Date.parse(d.desde);
  const hasta = d.hasta ? Date.parse(d.hasta) : desde + 24 * HORA;
  if (!Number.isFinite(desde) || t < desde || t >= hasta) return { muestra: "en_curso" };
  return {
    muestra: "pasada",
    nota: d.con_residentes === false ? "manual" : "sin_entregar",
    guardia: d.entrega?.nombre ?? null,
    tarde: Boolean(d.tarde),
  };
}
