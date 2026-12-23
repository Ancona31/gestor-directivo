/**
 * De la lectura de la mesa a lo que pinta el calendario común de teléfono (`quirofano/telefono`):
 * columnas, turnos, cirugías y «+». Solo arma; qué se puede poner dónde lo dicen las reglas de la mesa
 * (`mesa/util.ts`), las mismas de pantalla grande.
 */
import { hhmm } from "@/lib/dominio/quirofano/mesa/cadena";
import { rotuloTurno, TURNOS } from "@/lib/dominio/quirofano/mesa/horario";
import { servicioUnicoDeSala } from "@/lib/dominio/quirofano/mesa/salas";
import type {
  EspacioMesa,
  LecturaMesa,
  SalaMesa,
  Turno,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import { tramosDeTurno } from "../../telefono";
import { evaluarSoltar, puedePonerEn, siglasDueno, type Tomada } from "../util";
import { salasConTurnos, turnoDe } from "./logica";

/** Las salas en el orden del teléfono: primero lo que se reparte; la de un solo servicio, al final. */
export function salasEnOrden(lectura: LecturaMesa): (SalaMesa & { solo: string | null })[] {
  const salas = salasConTurnos(lectura).map((s) => ({
    ...s,
    solo: servicioUnicoDeSala(lectura.turnos.filter((t) => t.salaId === s.id)),
  }));
  return [...salas.filter((s) => !s.solo), ...salas.filter((s) => s.solo)];
}

/** Un lugar libre del turno: los espacios seguidos que van en el mismo «+». */
export interface LibreTel {
  espacios: number[];
  clase: ReturnType<typeof puedePonerEn>["clase"];
  puede: boolean;
  motivo: string | null;
}
export type PiezaTurno = { tipo: "ocupado"; e: EspacioMesa } | ({ tipo: "libre" } & LibreTel);

/**
 * Lo que lleva un turno, en orden: sus cirugías y lo libre. Un turno lleno o sin minutos no trae
 * ninguno libre (la misma regla de toda la mesa); lo prestado va aparte de lo de su dueño.
 */
export function piezasDeTurno(lectura: LecturaMesa, t: TurnoMesa, hoy: string): PiezaTurno[] {
  const out: PiezaTurno[] = [];
  const libre = (espacio: number) => {
    const p = puedePonerEn(lectura, t, hoy, espacio);
    const ultimo = out[out.length - 1];
    if (ultimo?.tipo === "libre" && ultimo.clase === p.clase && ultimo.puede === p.ok)
      ultimo.espacios.push(espacio);
    else
      out.push({
        tipo: "libre",
        espacios: [espacio],
        clase: p.clase,
        puede: p.ok,
        motivo: p.motivo,
      });
  };
  for (const x of tramosDeTurno(t)) {
    if (x.tipo === "libre") for (const e of x.espacios) libre(e.espacio);
    else if (x.e.cirugia || x.e.bloqueo) out.push({ tipo: "ocupado", e: x.e });
    else libre(x.e.espacio);
  }
  // Un turno completo libre (prestado completo) es un solo lugar.
  return t.turnoCompleto ? out.slice(0, 1) : out;
}

/** Cuántos «+» de la colegiada tiene (lo de la sala de un servicio, sin prestar, no cuenta). */
export const lugaresLibres = (lectura: LecturaMesa, turnos: (TurnoMesa | null)[], hoy: string) =>
  turnos.reduce(
    (n, t) =>
      n +
      (t && t.fecha >= hoy
        ? piezasDeTurno(lectura, t, hoy).filter(
            (p) => p.tipo === "libre" && p.clase !== "propia" && p.clase !== "candado",
          ).length
        : 0),
    0,
  );

export const turnosDelDia = (lectura: LecturaMesa, fecha: string) =>
  lectura.turnos.filter((t) => t.fecha === fecha);
export const turnosDeSala = (lectura: LecturaMesa, salaId: string, fecha: string) =>
  TURNOS.map((t) => turnoDe(lectura, salaId, fecha, t));

/** «Matutino 08:00–13:30» (en fin de semana, «Mañana…»). */
export const rotuloDeTurno = (t: TurnoMesa) =>
  `${rotuloTurno(t.turno, t.jornada)} ${hhmm(t.horario.P)}–${hhmm(t.horario.F)}`;

/**
 * Con algo tomado o en el dedo: en qué espacio de ese turno caería y si cabe. La que ya está en ese
 * turno no se ofrece ahí mismo (soltarla donde estaba no la mueve).
 */
export function destinoEnTurno(
  lectura: LecturaMesa,
  t: TurnoMesa,
  x: Tomada,
  hoy: string,
): { espacio: number; ok: boolean; motivo: string } {
  if (x.tipo === "mover") {
    const suyo = t.espacios.find(
      (e) => e.cirugia?.programacionId === x.cirugia.programacionId,
    )?.espacio;
    if (suyo !== undefined && x.completo === x.cirugia.turnoCompleto)
      return { espacio: suyo, ok: false, motivo: "Aquí está ahora" };
  }
  const libres = piezasDeTurno(lectura, t, hoy).flatMap((p) =>
    p.tipo === "libre" ? p.espacios : [],
  );
  let no: { espacio: number; ok: false; motivo: string } | null = null;
  for (const espacio of libres.length ? libres : [1]) {
    const r = evaluarSoltar(lectura, t, espacio, x, hoy);
    if (r.ok) return { espacio, ok: true, motivo: r.mensaje };
    no ??= { espacio, ok: false, motivo: r.mensaje };
  }
  return no!;
}

/** Los turnos que abre alguna de esas celdas (los que nunca abren no ocupan renglón). */
export const turnosQueAbren = (celdas: (turno: Turno) => (TurnoMesa | null)[]): Turno[] =>
  TURNOS.filter((t) => celdas(t).some((x) => x?.abierto));

/** Las siglas de quien tiene la sala, para decir por qué lo libre no se toma. */
export const duenoDe = siglasDueno;
