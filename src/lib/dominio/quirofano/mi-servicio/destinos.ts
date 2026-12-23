/**
 * Destinos válidos al programar o mover en Mi servicio (miservicio-decisiones §6), con el motivo de
 * los inválidos para la burbuja. La base vuelve a revisarlo todo (app.fn_ms_programar / fn_ms_mover).
 *   para cada (sala propia, fecha ≥ hoy, turno que abre):
 *     turno completo: válido sii el turno está vacío (sin programación ni préstamo) y cabe;
 *     si no: cada «+» (espacio base libre o el extra) donde cabe.
 *   Motivos: «Día pasado» · «Sala cerrada ese día» · «Sin turno» · «No cabe: terminaría a las HH:MM»
 *            · «Prestado» · «Solo con el turno vacío».
 */
import { hhmm } from "../mesa/cadena";
import { espacioExtra } from "../mesa/extra";
import { cabe } from "../mesa/suma";
import { claveDestino, filasMs } from "./filas";
import type { LecturaMiServicio, TurnoMs } from "./tipos";

export type Destino = { ok: true } | { ok: false; motivo: string };

export function destinosDeTurno(
  turno: TurnoMs,
  lectura: Pick<LecturaMiServicio, "hoy" | "reglas">,
  duracionMin: number,
  modo: "espacio" | "completo",
  excluir?: string,
): Map<string, Destino> {
  const out = new Map<string, Destino>();
  const n = lectura.reglas.espaciosPorTurno;
  const clave = (e: number) => claveDestino(turno.salaId, turno.fecha, turno.turno, e);
  const libres = turno.espacios
    .filter(
      (e) => (!e.cirugia || e.cirugia.programacionId === excluir) && !e.prestamo && !e.bloqueo,
    )
    .map((e) => e.espacio);
  const no = (motivo: string) => {
    for (const e of libres.length ? libres : [1]) out.set(clave(e), { ok: false, motivo });
    return out;
  };
  if (turno.fecha < lectura.hoy) return no("Día pasado");
  if (!turno.abierto) return no(turno.cerrado ? "Sala cerrada ese día" : "Sin turno");
  const filas = filasMs(turno, lectura.reglas.tiempoSalaMin, excluir);
  for (const e of turno.espacios) {
    if (e.prestamo && !e.cirugia) out.set(clave(e.espacio), { ok: false, motivo: "Prestado" });
  }
  const motivoNoCabe = (termina: number) => `No cabe: terminaría a las ${hhmm(termina - 1)}`;
  if (modo === "completo") {
    if (filas.length > 0) {
      for (const e of libres) out.set(clave(e), { ok: false, motivo: "Solo con el turno vacío" });
      return out;
    }
    const r = cabe(turno.horario, filas, n, { completo: true }, duracionMin);
    out.set(clave(1), r.cabe ? { ok: true } : { ok: false, motivo: motivoNoCabe(r.terminaMin) });
    return out;
  }
  if (filas.some((f) => f.turnoCompleto)) {
    for (const e of libres) out.set(clave(e), { ok: false, motivo: "Turno completo" });
    return out;
  }
  const candidatos = new Set<number>();
  for (let e = 1; e <= n; e++) if (!filas.some((f) => f.espacio === e)) candidatos.add(e);
  const extra = espacioExtra(turno.horario, filas, n, lectura.reglas.extraSiSobranMin);
  if (extra !== null) candidatos.add(extra);
  for (const e of candidatos) {
    const r = cabe(turno.horario, filas, n, { espacio: e }, duracionMin);
    out.set(clave(e), r.cabe ? { ok: true } : { ok: false, motivo: motivoNoCabe(r.terminaMin) });
  }
  return out;
}

/** Todos los destinos de la semana leída (claves «sala|fecha|turno|espacio»). */
export function destinosValidos(
  lectura: LecturaMiServicio,
  duracionMin: number,
  modo: "espacio" | "completo",
  excluir?: string,
): Map<string, Destino> {
  const out = new Map<string, Destino>();
  for (const t of lectura.turnos) {
    for (const [k, v] of destinosDeTurno(t, lectura, duracionMin, modo, excluir)) out.set(k, v);
  }
  return out;
}
