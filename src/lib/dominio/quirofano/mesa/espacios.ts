/**
 * Los espacios de un turno para pintar: «+», extras y horas, sin otra lógica en la pantalla.
 * Espejo de `app.mesa_turno_json` (1155, 1234). La lectura de la base ya los trae armados; esto sirve para
 * recalcular en el cliente (p. ej., el borrador de «Proponer espacios»).
 */
import { horasDelTurno, siguienteInicio, type FilaTurno } from "./cadena";
import { espacioExtra } from "./extra";
import { turnoLleno } from "./lleno";
import { quedanMin } from "./suma";
import type { BloqueoMesa, CirugiaMesa, EspacioMesa, TurnoMesa } from "./tipos";

export type FilaEspacio = FilaTurno & {
  cirugia?: CirugiaMesa | null;
  bloqueo?: BloqueoMesa | null;
};

export function armarEspacios(
  turno: Omit<TurnoMesa, "espacios" | "extraLibre" | "quedanMin">,
  filas: FilaEspacio[],
  n: number,
  umbral: number,
): Pick<TurnoMesa, "espacios" | "extraLibre" | "quedanMin"> {
  const h = turno.horario;
  const horas = horasDelTurno(h, filas, n);
  const espacios: EspacioMesa[] = [];
  const completo = turnoLleno(h, filas);
  const quedan = quedanMin(h, filas);
  const max = filas.reduce((m, f) => Math.max(m, f.espacio), 0);
  const tope = completo ? 0 : Math.max(n, max);
  if (completo) {
    for (const f of filas) {
      const x = horas.get(f.espacio);
      espacios.push({
        espacio: f.espacio,
        extra: false,
        cirugia: f.cirugia ?? null,
        bloqueo: f.bloqueo ?? null,
        inicioMin: x?.inicio ?? null,
        finMin: x?.fin ?? null,
      });
    }
  }
  for (let e = 1; e <= tope; e++) {
    const f = filas.find((x) => x.espacio === e);
    // Sin tiempo por aprovechar no hay lugar que ofrecer (ni «+»).
    if (!f && quedan <= 0) continue;
    const x = horas.get(e);
    espacios.push({
      espacio: e,
      extra: e > n,
      cirugia: f?.cirugia ?? null,
      bloqueo: f?.bloqueo ?? null,
      inicioMin: f ? (x?.inicio ?? null) : null,
      finMin: f ? (x?.fin ?? null) : null,
    });
  }
  const extraLibre = espacioExtra(h, filas, n, umbral);
  if (extraLibre !== null) {
    espacios.push({
      espacio: extraLibre,
      extra: true,
      cirugia: null,
      bloqueo: null,
      inicioMin: siguienteInicio(h, filas, n),
      finMin: null,
    });
  }
  return { espacios, extraLibre, quedanMin: quedan };
}

/** Las filas de un turno de la lectura (programaciones y bloqueos) para la cadena. */
export function filasDeTurno(turno: TurnoMesa): FilaEspacio[] {
  const out: FilaEspacio[] = [];
  for (const e of turno.espacios) {
    if (e.cirugia) {
      out.push({
        espacio: e.espacio,
        duracionMin: e.cirugia.duracionMin,
        turnoCompleto: e.cirugia.turnoCompleto,
        horaFija: e.cirugia.horaFija,
        inicioMin: e.cirugia.inicioMin,
        finMin: e.cirugia.finMin,
        cirugia: e.cirugia,
      });
    } else if (e.bloqueo) {
      out.push({
        espacio: e.espacio,
        duracionMin: e.bloqueo.duracionMin,
        turnoCompleto: false,
        horaFija: false,
        bloqueo: e.bloqueo,
      });
    }
  }
  return out;
}
