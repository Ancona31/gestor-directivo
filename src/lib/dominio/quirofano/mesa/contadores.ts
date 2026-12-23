/**
 * Contadores de la mesa: «TyO · 7 espacios esta semana» (sin tope). Un turno completo cuenta como
 * N espacios (los que funde).
 */
import { hayLugar } from "./lleno";
import { prestamoLibreEn } from "./salas";
import type { LecturaMesa, TurnoMesa } from "./tipos";

/**
 * Espacios de la colegiada que ocupa un servicio. S4: lo que un servicio programa en su sala propia
 * no cuenta (no se reparte en la mesa); lo que toma prestado u ofrecido de otra, sí.
 */
export function espaciosDeServicio(lectura: LecturaMesa, servicioHospitalId: string): number {
  const n = lectura.reglas.espaciosPorTurno;
  let total = 0;
  for (const t of lectura.turnos) {
    if (t.propiaDe && t.propiaDe === servicioHospitalId) continue;
    for (const e of t.espacios) {
      if (e.cirugia && e.cirugia.servicioHospitalId === servicioHospitalId) {
        total += t.turnoCompleto || e.cirugia.turnoCompleto ? n : 1;
      }
    }
  }
  return total;
}

/** Espacios libres de un turno: base vacíos más el extra; lleno o con 0 minutos, ninguno (`hayLugar`). */
export function libresDeTurno(t: TurnoMesa, n: number): number {
  if (!hayLugar(t)) return 0;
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

/**
 * S4 · lo que la MESA reparte de un turno. Sala de la colegiada: igual que `libresDeTurno` /
 * `ocupadosDeTurno`. Sala propia: solo cuenta lo que la mesa usa (lo prestado y libre; lo ofrecido con
 * la junta ya iniciada) y lo que otro servicio tomó; lo del dueño en su sala se lleva en «Mi servicio».
 */
export function libresEnLaMesa(t: TurnoMesa, n: number): number {
  if (!t.propiaDe) return libresDeTurno(t, n);
  if (!t.abierto) return 0;
  // Lo prestado y libre se puede tomar aunque su reserva llene el turno.
  const usa = (e: number) => (!!t.ofrecidoAbierto && hayLugar(t)) || prestamoLibreEn(t, e) !== null;
  if (t.turnoCompleto) {
    const x = t.espacios[0];
    return x && !x.cirugia && !x.bloqueo && prestamoLibreEn(t, x.espacio) !== null ? 1 : 0;
  }
  let libres = 0;
  for (let e = 1; e <= n; e++) {
    const x = t.espacios.find((s) => s.espacio === e);
    if ((!x || (!x.cirugia && !x.bloqueo)) && usa(e)) libres += 1;
  }
  return libres + (t.extraLibre !== null && t.ofrecidoAbierto ? 1 : 0);
}

export function ocupadosEnLaMesa(t: TurnoMesa, n: number): number {
  if (!t.propiaDe) return ocupadosDeTurno(t, n);
  return (
    t.espacios.filter((e) => e.cirugia && e.cirugia.servicioHospitalId !== t.propiaDe).length *
    (t.turnoCompleto ? n : 1)
  );
}
