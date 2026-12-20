/**
 * Préstamos por espacios (§7). Espejo de `app.fn_ms_prestar` (1203):
 *   espacio: el ÚLTIMO espacio base libre (N, o N-1…); reserva el tiempo de sala y debe caber.
 *   turno completo: solo con el turno vacío (sin programaciones ni préstamos).
 *   No se presta ni recupera con la junta abierta (en sesión o congelada).
 */
import { cabe } from "../mesa/suma";
import type { FaseMesa } from "../mesa/tipos";
import { hhmm } from "../mesa/cadena";
import { filasMs } from "./filas";
import type { TurnoMs } from "./tipos";

const ocupado = (e: TurnoMs["espacios"][number]) => !!(e.cirugia || e.prestamo || e.bloqueo);

export function espacioParaPrestar(turno: TurnoMs, n: number): number | null {
  if (turno.turnoCompleto) return null;
  for (let e = n; e >= 1; e--) {
    const x = turno.espacios.find((y) => y.espacio === e);
    if (!x || !ocupado(x)) return e;
  }
  return null;
}

/** null si se puede; si no, el motivo en llano. */
export function puedePrestar(
  turno: TurnoMs,
  fase: FaseMesa,
  completo: boolean,
  reglas?: { espaciosPorTurno: number; tiempoSalaMin: number },
): string | null {
  if (fase === "en_sesion" || fase === "congelada")
    return "Junta abierta: se presta después de la junta";
  if (!turno.abierto) return turno.cerrado ? "Sala cerrada ese día" : "Sin turno";
  const n = reglas?.espaciosPorTurno ?? 2;
  if (completo) return turno.espacios.some(ocupado) ? "Solo con el turno vacío" : null;
  const e = espacioParaPrestar(turno, n);
  if (e === null) return "No queda un espacio libre para prestar";
  if (reglas) {
    const r = cabe(
      turno.horario,
      filasMs(turno, reglas.tiempoSalaMin),
      n,
      { espacio: e },
      reglas.tiempoSalaMin,
    );
    if (!r.cabe) return `No cabe: terminaría a las ${hhmm(r.terminaMin - 1)}`;
  }
  return null;
}

/** Recuperar: solo si nadie lo tomó y no hay junta abierta. */
export function puedeRecuperar(prestamo: { tomado: unknown }, fase: FaseMesa): string | null {
  if (prestamo.tomado) return "Ya lo apartó otro servicio";
  if (fase === "en_sesion" || fase === "congelada")
    return "Junta abierta: se recupera después de la junta";
  return null;
}
