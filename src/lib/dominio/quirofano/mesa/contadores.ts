/**
 * Contadores de la mesa: «TyO · 7 espacios esta semana» (sin tope). Un turno completo cuenta como
 * N espacios (los que funde).
 */
import type { LecturaMesa, TurnoMesa } from "./tipos";

export function espaciosDeServicio(lectura: LecturaMesa, servicioHospitalId: string): number {
  const n = lectura.reglas.espaciosPorTurno;
  let total = 0;
  for (const t of lectura.turnos) {
    for (const e of t.espacios) {
      if (e.cirugia && e.cirugia.servicioHospitalId === servicioHospitalId) {
        total += e.cirugia.turnoCompleto ? n : 1;
      }
    }
  }
  return total;
}

/** Espacios libres de un turno abierto: base vacíos (sin turno completo) más el extra que se ofrece. */
export function libresDeTurno(t: TurnoMesa, n: number): number {
  if (!t.abierto || t.turnoCompleto) return 0;
  let libres = 0;
  for (let e = 1; e <= n; e++) {
    const x = t.espacios.find((s) => s.espacio === e);
    if (!x || (!x.cirugia && !x.bloqueo)) libres += 1;
  }
  return libres + (t.extraLibre !== null ? 1 : 0);
}

/** Espacios ocupados de un turno (turno completo = N). */
export function ocupadosDeTurno(t: TurnoMesa, n: number): number {
  if (t.turnoCompleto) return n;
  return t.espacios.filter((e) => e.cirugia || e.bloqueo).length;
}
