/**
 * Préstamos por espacios (§7). Espejo de `app.fn_ms_prestar` (1203):
 *   espacio: el ÚLTIMO espacio base libre (N, o N-1…); reserva el tiempo de sala y debe caber.
 *   turno completo: solo con el turno vacío (sin programaciones ni préstamos).
 *   No se presta ni recupera con la junta abierta (en sesión o congelada).
 */
import { cabe } from "../mesa/suma";
import type { FaseMesa, Turno } from "../mesa/tipos";
import { hhmm } from "../mesa/cadena";
import { filasMs } from "./filas";
import type { PasoDeshacer } from "./deshacer";
import type { PrestamoMs, TurnoMs } from "./tipos";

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
  hoy?: string,
): string | null {
  if (fase === "en_sesion" || fase === "congelada")
    return "Junta abierta: se presta después de la junta";
  if (hoy && turno.fecha < hoy) return "Día pasado";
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

// ── S4: piezas de Mi servicio para préstamos, ofrecido y junta ──────────────────────────────────

/** La junta abierta (en sesión o congelada): lo prestado y lo ofrecido son del moderador. */
export const juntaAbierta = (fase: FaseMesa): boolean =>
  fase === "en_sesion" || fase === "congelada";

/** El aviso de la barra de Mi servicio mientras sesiona la colegiada (§9). */
export const AVISO_JUNTA_MS = "Junta abierta · Tus salas propias siguen normales";

/**
 * Qué se congela en Mi servicio por la fase de la colegiada (§7–§9): durante la junta abierta no se
 * presta ni se recupera; programar, mover, reordenar y desprogramar en las salas propias siguen
 * normales en cualquier fase (también lo ofrecido y libre: gana el primero).
 */
export function congeladoEnMiServicio(fase: FaseMesa): {
  prestar: boolean;
  recuperar: boolean;
  programar: boolean;
  mover: boolean;
  motivo: string | null;
} {
  const junta = juntaAbierta(fase);
  return {
    prestar: junta,
    recuperar: junta,
    programar: false,
    mover: false,
    motivo: junta ? "Junta abierta: se presta o recupera después de la junta" : null,
  };
}

export type EstadoPrestamo = "libre" | "tomado";
export const estadoPrestamo = (p: Pick<PrestamoMs, "tomado">): EstadoPrestamo =>
  p.tomado ? "tomado" : "libre";

/** «Prestado · libre en la mesa» o «Prestado a CG». */
export function textoPrestamo(p: Pick<PrestamoMs, "tomado">): string {
  if (!p.tomado) return "Prestado · libre en la mesa";
  return `Prestado a ${p.tomado.abreviatura || "otro servicio"}`;
}

/** El paso de «Deshacer» de un préstamo recién hecho (prestar → recuperar). */
export function pasoPrestar(
  lugar: { salaId: string; fecha: string; turno: Turno },
  completo: boolean,
  prestamoId: string,
): PasoDeshacer {
  return { tipo: "prestar", prestamoId, ...lugar, completo };
}

/** El paso de «Deshacer» de un préstamo recuperado (recuperar → prestar de nuevo). */
export function pasoRecuperar(
  p: Pick<PrestamoMs, "id" | "salaId" | "fecha" | "turno" | "turnoCompleto">,
): PasoDeshacer {
  return {
    tipo: "recuperar",
    prestamoId: p.id,
    salaId: p.salaId,
    fecha: p.fecha,
    turno: p.turno,
    completo: p.turnoCompleto,
  };
}

/**
 * Completa el id que un paso de «Deshacer» no conocía antes de ejecutarse (el préstamo o la
 * programación que la base acaba de crear) con lo que respondió la base.
 */
export function completarPaso(paso: PasoDeshacer, resultado: object): PasoDeshacer {
  const r = resultado as { prestamoId?: unknown; programacionId?: unknown };
  if (paso.tipo === "prestar" && !paso.prestamoId && typeof r.prestamoId === "string")
    return { ...paso, prestamoId: r.prestamoId };
  if (
    (paso.tipo === "programar" || paso.tipo === "desprogramar") &&
    !paso.programacionId &&
    typeof r.programacionId === "string"
  )
    return { ...paso, programacionId: r.programacionId };
  return paso;
}
