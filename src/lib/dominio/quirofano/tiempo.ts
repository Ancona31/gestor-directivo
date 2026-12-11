/**
 * Tiempo quirúrgico de una sala: lógica pura, sin React, sin zona horaria y sin la hora del día.
 *
 * Unidad: MINUTOS. Dentro de un día quirúrgico, el minuto 0 es la medianoche de esa fecha; el
 * nocturno que cruza la medianoche sigue contando (01:00 del día siguiente = minuto 1500). Para
 * comparar cirugías de días distintos (el nocturno del lunes contra la mañana del martes) quien
 * llama pasa todo en minutos desde una misma medianoche de referencia (`minutoAbsoluto`).
 *
 * Reglas (quirofano-servicio.md §6 y plan técnico §1.4):
 * - Regla de oro: en una sala no hay dos cirugías a la vez. Intervalos semiabiertos [inicio, fin):
 *   una que termina 10:00 y otra que empieza 10:00 no chocan (igual que la restricción de la base).
 * - La preparación de sala y el fin del turno NO bloquean: solo avisan.
 */

import { diasEntre, sumarDias } from "./dia";
import { ETIQUETA_TURNO, TURNOS_QUIRURGICOS, type TurnoQuirurgico } from "./tipos";

// El turno, su orden y su rótulo son del contrato (Q0, `./tipos.ts`, atado al enum de la base);
// aquí solo se re-exportan con los nombres que ya usan el tablero y el hospital.
export type { TurnoQuirurgico };

export const ORDEN_TURNOS: readonly TurnoQuirurgico[] = TURNOS_QUIRURGICOS;

export const NOMBRE_TURNO: Readonly<Record<TurnoQuirurgico, string>> = ETIQUETA_TURNO;

/** Horario de un turno: «HH:MM». Si `fin` ≤ `inicio`, termina al día siguiente (el nocturno). */
export interface HorarioTurno {
  turno: TurnoQuirurgico;
  inicio: string;
  fin: string;
}

/**
 * Horario de fábrica (Ángel, 10-dic): matutino de 8 a 2, vespertino de 2 a 8:30 y nocturno de
 * 8:30 en adelante. Fin del nocturno (decisión del jefe, 11-dic): 07:00 del día siguiente, con el
 * cambio de guardia. Entre las 07:00 y las 08:00 no hay turno («fuera de turno»: aviso, no
 * bloqueo). Sábado y domingo, los mismos tres. Los edita la unidad.
 */
export const TURNOS_DE_FABRICA: readonly HorarioTurno[] = [
  { turno: "matutino", inicio: "08:00", fin: "14:00" },
  { turno: "vespertino", inicio: "14:00", fin: "20:30" },
  { turno: "nocturno", inicio: "20:30", fin: "07:00" },
];

/** Preparación de sala de fábrica entre cirugías (min). */
export const PREPARACION_DE_FABRICA = 45;

/** Intervalo semiabierto [inicio, fin) en minutos. */
export interface Intervalo {
  inicio: number;
  fin: number;
}

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** «20:30» → 1230. */
export function minutoDeHora(hora: string): number {
  const m = HORA.exec(hora);
  if (!m) throw new Error(`Hora inválida: "${hora}"`);
  return Number(m[1]) * 60 + Number(m[2]);
}

const dos = (n: number) => String(n).padStart(2, "0");

/** 1230 → «20:30»; 1500 → «01:00» (la hora del reloj, aunque sea del día siguiente). */
export function horaDeMinuto(minuto: number): string {
  const m = ((Math.round(minuto) % 1440) + 1440) % 1440;
  return `${dos(Math.floor(m / 60))}:${dos(m % 60)}`;
}

/** 150 → «2 h 30 min»; 60 → «1 h»; 45 → «45 min». */
export function duracionLarga(min: number): string {
  const h = Math.floor(min / 60);
  const r = min % 60;
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`;
}

/** 150 → «2 h 30»; 60 → «1 h»; 45 → «45 min» (para botones y huecos). */
export function duracionCorta(min: number): string {
  const h = Math.floor(min / 60);
  const r = min % 60;
  return h ? (r ? `${h} h ${r}` : `${h} h`) : `${r} min`;
}

/** Ventana de un turno en minutos de su día quirúrgico (el nocturno: 1230 a 1860). */
export function ventanaDeTurno(horario: HorarioTurno): Intervalo {
  const inicio = minutoDeHora(horario.inicio);
  let fin = minutoDeHora(horario.fin);
  if (fin <= inicio) fin += 1440;
  return { inicio, fin };
}

/** Texto del horario: «08:00–14:00» o «20:30 en adelante» si cruza la medianoche. */
export function textoHorario(horario: HorarioTurno): string {
  const v = ventanaDeTurno(horario);
  return v.fin > 1440 ? `${horario.inicio} en adelante` : `${horario.inicio}–${horario.fin}`;
}

/** El turno al que pertenece un minuto de su día quirúrgico (o null si cae fuera de todos). */
export function turnoDelMinuto(
  minuto: number,
  turnos: readonly HorarioTurno[],
): TurnoQuirurgico | null {
  for (const t of turnos) {
    const v = ventanaDeTurno(t);
    if (minuto >= v.inicio && minuto < v.fin) return t.turno;
  }
  return null;
}

/**
 * Día quirúrgico de una hora de reloj: la de 01:00 del martes es del nocturno del lunes (plan
 * técnico §1.4, «la de 01:00 del nocturno es del día anterior»). Devuelve la fecha y el minuto
 * dentro de ese día quirúrgico.
 */
export function diaQuirurgico(
  fechaReloj: string,
  minutoReloj: number,
  turnos: readonly HorarioTurno[],
): { fecha: string; minuto: number } {
  if (minutoReloj < 0 || minutoReloj >= 1440) throw new Error("El minuto de reloj va de 0 a 1439");
  const delDia = turnoDelMinuto(minutoReloj, turnos);
  if (delDia === null) {
    const ayer = minutoReloj + 1440;
    if (turnoDelMinuto(ayer, turnos) !== null)
      return { fecha: sumarDias(fechaReloj, -1), minuto: ayer };
  }
  return { fecha: fechaReloj, minuto: minutoReloj };
}

/** Hora de pared «AAAA-MM-DDTHH:MM» de un minuto de un día quirúrgico (para la base). */
export function paredDe(fecha: string, minuto: number): string {
  const dias = Math.floor(minuto / 1440);
  return `${sumarDias(fecha, dias)}T${horaDeMinuto(minuto)}`;
}

/** Minuto de un día quirúrgico contado desde la medianoche de `referencia`. */
export function minutoAbsoluto(referencia: string, fecha: string, minuto: number): number {
  return diasEntre(referencia, fecha) * 1440 + minuto;
}

/** ¿Se enciman? Semiabiertos: terminar a las 10:00 y empezar a las 10:00 no choca. */
export function traslapan(a: Intervalo, b: Intervalo): boolean {
  return a.inicio < b.fin && b.inicio < a.fin;
}

/** La primera ocupada con la que se encima el intervalo (o null). */
export function primeraEncimada<T extends Intervalo>(
  ocupadas: readonly T[],
  lugar: Intervalo,
): T | null {
  let primera: T | null = null;
  for (const o of ocupadas)
    if (traslapan(o, lugar) && (primera === null || o.inicio < primera.inicio)) primera = o;
  return primera;
}

const ordenar = <T extends Intervalo>(l: readonly T[]) =>
  [...l].sort((x, y) => x.inicio - y.inicio || x.fin - y.fin);

export interface ArgumentosHuecos {
  /** Cirugías de la sala (en la misma escala que la ventana; pueden ser de otros días). */
  ocupadas: readonly Intervalo[];
  /** Ventana del turno. */
  ventana: Intervalo;
  /** Preparación de sala entre cirugías (min). */
  preparacionMin: number;
  /** Largo mínimo de un hueco para contarlo (min). Por omisión 1. */
  minimoMin?: number;
}

/**
 * Huecos libres de una sala dentro de un turno, respetando la preparación de sala antes y después
 * de cada cirugía (también de una que viene del turno anterior o sigue en el siguiente).
 */
export function huecosLibres({
  ocupadas,
  ventana,
  preparacionMin,
  minimoMin = 1,
}: ArgumentosHuecos): Intervalo[] {
  const L = ordenar(ocupadas);
  const out: Intervalo[] = [];
  let p = ventana.inicio;
  for (const c of L) {
    if (c.fin <= ventana.inicio) {
      // Terminó antes del turno: aún le toca su preparación.
      p = Math.max(p, c.fin + preparacionMin);
      continue;
    }
    if (c.inicio >= ventana.fin + preparacionMin) break;
    const e = Math.min(c.inicio - preparacionMin, ventana.fin);
    if (e - p >= minimoMin) out.push({ inicio: p, fin: e });
    p = Math.max(p, c.fin + preparacionMin);
  }
  if (ventana.fin - p >= minimoMin) out.push({ inicio: p, fin: ventana.fin });
  return out;
}

/** El inicio del primer hueco del turno donde cabe la duración, o null. */
export function primerHueco(args: ArgumentosHuecos & { duracionMin: number }): number | null {
  const h = huecosLibres({ ...args, minimoMin: args.duracionMin });
  return h.length ? h[0].inicio : null;
}

export type AvisoLugar =
  | { tipo: "fin_de_turno"; fin: number; finTurno: number }
  | { tipo: "fuera_de_turno"; inicio: number }
  | { tipo: "preparacion_antes"; minutos: number; terminaPrevia: number }
  | { tipo: "preparacion_despues"; minutos: number; iniciaSiguiente: number };

export interface RevisionLugar<T extends Intervalo> {
  /** La cirugía con la que se encima (bloquea). */
  encima: T | null;
  /** Avisos que no impiden (solo si no se encima). */
  avisos: AvisoLugar[];
}

/**
 * ¿Se puede poner aquí? Bloquea solo si se encima con otra cirugía de la sala. Avisa si empieza
 * fuera de todo turno (07:00–08:00 de fábrica), si termina después del fin del turno o si queda
 * menos preparación de sala que la configurada.
 */
export function revisarLugar<T extends Intervalo>(args: {
  ocupadas: readonly T[];
  lugar: Intervalo;
  /** Ventana del turno en que empieza (null: empieza fuera de turno). */
  ventana: Intervalo | null;
  preparacionMin: number;
}): RevisionLugar<T> {
  const { ocupadas, lugar, ventana, preparacionMin } = args;
  const encima = primeraEncimada(ocupadas, lugar);
  if (encima) return { encima, avisos: [] };
  const avisos: AvisoLugar[] = [];
  const L = ordenar(ocupadas);
  const previa = [...L].reverse().find((c) => c.fin <= lugar.inicio);
  const siguiente = L.find((c) => c.inicio >= lugar.fin);
  if (previa && lugar.inicio - previa.fin < preparacionMin)
    avisos.push({
      tipo: "preparacion_antes",
      minutos: lugar.inicio - previa.fin,
      terminaPrevia: previa.fin,
    });
  if (siguiente && siguiente.inicio - lugar.fin < preparacionMin)
    avisos.push({
      tipo: "preparacion_despues",
      minutos: siguiente.inicio - lugar.fin,
      iniciaSiguiente: siguiente.inicio,
    });
  if (!ventana) avisos.push({ tipo: "fuera_de_turno", inicio: lugar.inicio });
  else if (lugar.fin > ventana.fin)
    avisos.push({ tipo: "fin_de_turno", fin: lugar.fin, finTurno: ventana.fin });
  return { encima: null, avisos };
}

/** El aviso en llano. */
export function textoAviso(aviso: AvisoLugar, preparacionMin: number, turno?: string): string {
  switch (aviso.tipo) {
    case "fuera_de_turno":
      return `Empieza a las ${horaDeMinuto(aviso.inicio)}, fuera de turno: a esa hora no hay turno quirúrgico.`;
    case "fin_de_turno":
      return `Termina a las ${horaDeMinuto(aviso.fin)}, después del fin del turno${
        turno ? ` ${turno.toLowerCase()}` : ""
      } (${horaDeMinuto(aviso.finTurno)}).`;
    case "preparacion_antes":
      return `Quedan ${aviso.minutos} min de preparación de sala después de la cirugía que termina a las ${horaDeMinuto(
        aviso.terminaPrevia,
      )}. Lo configurado son ${preparacionMin} min.`;
    case "preparacion_despues":
      return `Quedan ${aviso.minutos} min de preparación de sala antes de la cirugía de las ${horaDeMinuto(
        aviso.iniciaSiguiente,
      )}. Lo configurado son ${preparacionMin} min.`;
  }
}

/** Aviso corto (el del aviso con «Deshacer» al mover). */
export function textoAvisoCorto(aviso: AvisoLugar): string {
  if (aviso.tipo === "fin_de_turno") return "termina después del turno";
  if (aviso.tipo === "fuera_de_turno") return "empieza fuera de turno";
  return "queda menos preparación de sala";
}

/**
 * El primer momento del turno donde cabe la duración: primero respetando la preparación y el fin
 * del turno (el primer hueco); si no, el primer inicio (cada `paso` min dentro del turno) que solo
 * no se encima. Null si no cabe sin encimarse: «No alcanza el tiempo quirúrgico para esta cirugía».
 */
export function cabeEnTurno(args: {
  ocupadas: readonly Intervalo[];
  ventana: Intervalo;
  duracionMin: number;
  preparacionMin: number;
  paso?: number;
}): number | null {
  const { ocupadas, ventana, duracionMin, preparacionMin, paso = 15 } = args;
  const h = primerHueco({ ocupadas, ventana, preparacionMin, duracionMin });
  if (h !== null) return h;
  for (let a = ventana.inicio; a < ventana.fin; a += paso)
    if (!primeraEncimada(ocupadas, { inicio: a, fin: a + duracionMin })) return a;
  return null;
}

export const NO_ALCANZA = "No alcanza el tiempo quirúrgico para esta cirugía";
