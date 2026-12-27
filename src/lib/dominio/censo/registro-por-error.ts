/** Retirar por error y anular el ingreso a quien tiene cirugía programada (1464): lo que contestan y lo que se dice. Puro. */
import type { CirugiaDelEgreso, CirugiaQuitada } from "./egreso-con-cirugia";

export type RegistroQuitado =
  | {
      hecho: true;
      /** Cuándo se registró: con eso la base sabe cuál se deshace. */
      registro: string | null;
      /** null: ya estaba retirado y esta vez no quitó nada. */
      quitadas: CirugiaQuitada[] | null;
      /** Quien lo quitó lo puede deshacer. */
      seDeshace: boolean;
      /** Cuántos minutos tiene quien anuló; null si no aplica. */
      minutos: number | null;
    }
  /** No se guardó: se cancelarían estas, que no se veían o cambiaron. */
  | { hecho: false; cirugias: CirugiaDelEgreso[] };

export type ComoSeQuita = "retirar" | "anular";
export const MOTIVO_REGISTRO_POR_ERROR = "Registro por error";

const TEXTOS = {
  retirar: {
    seCancela: "Al retirarlo se cancela",
    boton: "Retirar y cancelar",
    cerrarAntes: "Antes de retirarlo",
    hecho: "Retirado del censo por error",
  },
  anular: {
    seCancela: "Al anular el ingreso se cancela",
    boton: "Anular ingreso y cancelar",
    cerrarAntes: "Antes de anular el ingreso",
    hecho: "Ingreso anulado",
  },
} as const;

export const textosDelRegistro = (como: ComoSeQuita, varias = false) => ({
  ...TEXTOS[como],
  boton: `${TEXTOS[como].boton} ${varias ? "cirugías" : "cirugía"}`,
});

/** Hasta cuándo se deshace, para quien lo acaba de quitar. */
export const plazoDelRegistro = (esJefe: boolean, minutos: number | null): string =>
  esJefe
    ? "Después también se puede restituir en Jefatura › Servicio."
    : `Lo puedes deshacer ${minutos ? `durante ${minutos} minutos` : "unos minutos"}; después, solo el jefe.`;
