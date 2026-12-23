/** Lo ocupado de cada turno por día (Mes del teléfono), con las cuentas que ya trae la semana. */
import { TURNOS } from "../mesa/horario";
import type { LecturaMiServicio, OcupacionDiaMs } from "./tipos";

/**
 * Por turno: minutos usados entre los aprovechables de las salas propias que lo abren ese día. Un turno
 * completo cuenta entero; lo prestado ya viene descontado de lo que queda.
 */
export function ocupacionDeSemana(
  l: Pick<LecturaMiServicio, "dias" | "turnos" | "festivos">,
): OcupacionDiaMs[] {
  return l.dias.map((fecha) => {
    const delDia = l.turnos.filter((t) => t.fecha === fecha);
    const ocupacion: OcupacionDiaMs["ocupacion"] = {};
    for (const turno of TURNOS) {
      let usado = 0;
      let total = 0;
      for (const t of delDia) {
        if (t.turno !== turno || !t.abierto || t.horario.L <= 0) continue;
        total += t.horario.L;
        usado += t.turnoCompleto ? t.horario.L : t.horario.L - Math.max(0, t.quedanMin);
      }
      if (total) ocupacion[turno] = Math.max(0, Math.min(100, Math.round((usado / total) * 100)));
    }
    return {
      fecha,
      cirugias: delDia.reduce(
        (n, t) => n + t.espacios.filter((e) => e.cirugia && !e.prestamo).length,
        0,
      ),
      festivo: l.festivos[fecha] ?? null,
      ocupacion,
    };
  });
}
