/** Retirar por error y anular el ingreso a quien tiene cirugía programada (1476): lo que contestan y lo que se dice. Puro. */
import { fechaLarga } from "../quirofano/dia";
import type { CirugiaDelEgreso, CirugiaQuitada } from "./egreso-con-cirugia";

/** La que ya venía de consulta externa: no se cancela, solo se separa del ingreso. */
export type CirugiaSeparada = Pick<CirugiaDelEgreso, "que" | "fecha">;

/** Lo que pasaría con cada una. Se pregunta solo por las que se cancelan. */
export interface CirugiasDelRegistro {
  cirugias: CirugiaDelEgreso[];
  separadas: CirugiaSeparada[];
}

export type RegistroQuitado =
  | {
      hecho: true;
      /** Cuándo se registró: con eso la base sabe cuál se deshace. */
      registro: string | null;
      /** null: ya estaba retirado y esta vez no quitó nada. */
      quitadas: CirugiaQuitada[] | null;
      separadas: CirugiaSeparada[];
      /** Quien lo quitó lo puede deshacer. */
      seDeshace: boolean;
      /** Cuántos minutos tiene quien anuló; null si no aplica. */
      minutos: number | null;
    }
  /** No se guardó: se cancelarían estas, que no se veían o cambiaron. */
  | ({ hecho: false } & CirugiasDelRegistro);

export type ComoSeQuita = "retirar" | "anular";
export const MOTIVO_REGISTRO_POR_ERROR = "Registro por error";

const TEXTOS = {
  retirar: {
    seCancela: "Al retirarlo se cancela",
    boton: "Retirar y cancelar",
    hecho: "Retirado del censo por error",
  },
  anular: {
    seCancela: "Al anular el ingreso se cancela",
    boton: "Anular ingreso y cancelar",
    hecho: "Ingreso anulado",
  },
} as const;

export const textosDelRegistro = (como: ComoSeQuita, varias = false) => ({
  ...TEXTOS[como],
  boton: `${TEXTOS[como].boton} ${varias ? "cirugías" : "cirugía"}`,
});

/** Qué pasa con la de consulta externa; null si no tiene. */
export function loQueConserva(cs: readonly CirugiaSeparada[]): string | null {
  const c = cs[0];
  if (!c) return null;
  if (cs.length > 1)
    return "Sus cirugías de consulta externa no se cancelan: conservan su fecha, su sala y su material.";
  return c.fecha
    ? `Su cirugía del ${fechaLarga(c.fecha)} viene de consulta externa: conserva su fecha, su sala y su material.`
    : `${c.que} viene de consulta externa: no se cancela.`;
}

/** Hasta cuándo se deshace, para quien lo acaba de quitar. */
export const plazoDelRegistro = (esJefe: boolean, minutos: number | null): string =>
  esJefe
    ? "Después también se puede restituir en Jefatura › Servicio."
    : `Lo puedes deshacer ${minutos ? `durante ${minutos} minutos` : "unos minutos"}; después, solo el jefe.`;
