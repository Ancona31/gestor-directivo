/**
 * Textos de la mesa: el lugar «Sala 1 · mié 6 · TM · espacio 2». Espejo de `app.mesa_lugar_texto`
 * (1152), que no lleva el espacio.
 */
import { abrevTurno } from "./horario";
import type { Jornada, Turno } from "./tipos";

/**
 * Se mandó y no llegó la respuesta (sin red, o se perdió de regreso): pudo guardarse. Nunca «no se
 * pudo»: invitaría a repetir algo que quizá ya quedó.
 */
export const noSabemosSi = (que = "se guardó") =>
  `No sabemos si ${que}; revísalo antes de repetir.`;

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

/** «mié 6» de «AAAA-MM-DD». */
export function diaCorto(fecha: string): string {
  const [a, m, d] = fecha.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return `${DIAS[f.getUTCDay()]} ${f.getUTCDate()}`;
}

export function lugarTexto(
  salaNombre: string,
  fecha: string,
  turno: Turno,
  jornada: Jornada,
  espacio: number | null,
  extra: boolean,
  completo: boolean,
): string {
  const partes = [salaNombre, diaCorto(fecha), abrevTurno(turno, jornada)];
  if (completo) partes.push("turno completo");
  else if (espacio !== null)
    partes.push(extra ? `espacio ${espacio} (extra)` : `espacio ${espacio}`);
  return partes.join(" · ");
}
