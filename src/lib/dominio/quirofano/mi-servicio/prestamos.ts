/**
 * Préstamos por espacios (§7). Espejo de `app.fn_ms_prestar`:
 *   espacio: el que se tocó, cualquiera de los base (1…N) mientras esté libre; reserva el tiempo de sala
 *   y debe caber.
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

/** Prestar ese espacio (o el turno completo): null si se puede; si no, el motivo en llano. */
export function puedePrestar(
  turno: TurnoMs,
  fase: FaseMesa,
  que: number | "completo",
  reglas?: { espaciosPorTurno: number; tiempoSalaMin: number },
  hoy?: string,
): string | null {
  if (fase === "en_sesion" || fase === "congelada")
    return "Junta abierta: se presta después de la junta";
  if (hoy && turno.fecha < hoy) return "Día pasado";
  if (!turno.abierto) return turno.cerrado ? "Sala cerrada ese día" : "Sin turno";
  const n = reglas?.espaciosPorTurno ?? 2;
  if (que === "completo") return turno.espacios.some(ocupado) ? "Solo con el turno vacío" : null;
  if (que < 1 || que > n) return "Solo se prestan los espacios del turno";
  const e = turno.espacios.find((x) => x.espacio === que);
  if (turno.turnoCompleto || (e && ocupado(e))) return "Ese espacio ya está ocupado";
  if (reglas) {
    const r = cabe(
      turno.horario,
      filasMs(turno, reglas.tiempoSalaMin),
      n,
      { espacio: que },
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

/** Lo que se manda a prestar: un espacio, o el turno completo (que usa el 1). */
export const loPrestado = (que: number | "completo"): { espacio: number; completo: boolean } =>
  que === "completo" ? { espacio: 1, completo: true } : { espacio: que, completo: false };

/** El paso de «Deshacer» de un préstamo recién hecho (prestar → recuperar). */
export function pasoPrestar(
  lugar: { salaId: string; fecha: string; turno: Turno },
  que: number | "completo",
  prestamoId: string,
): PasoDeshacer {
  return { tipo: "prestar", prestamoId, ...lugar, ...loPrestado(que) };
}

/** El paso de «Deshacer» de un préstamo recuperado (recuperar → prestar de nuevo ese mismo espacio). */
export function pasoRecuperar(
  p: Pick<PrestamoMs, "id" | "salaId" | "fecha" | "turno" | "espacio" | "turnoCompleto">,
): PasoDeshacer {
  return {
    tipo: "recuperar",
    prestamoId: p.id,
    salaId: p.salaId,
    fecha: p.fecha,
    turno: p.turno,
    espacio: p.espacio,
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
