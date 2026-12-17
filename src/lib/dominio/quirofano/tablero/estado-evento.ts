/**
 * Color de ESTADO del evento de una cirugía en los tableros (QC1; Ángel, 17-dic: «cuando se
 * confirma que una cirugía ya fue operada… que el color de estado del evento cambie a verde. Si se
 * suspendieron, rojo. Las canceladas, rojo y con taches en el texto»; y del colegiado: «el evento
 * tiene un chip de un color del servicio, pero el evento global debe ser del color del estado»).
 *
 * - «Mi servicio»: programada de piso azul y de consulta externa turquesa (los de siempre).
 * - Tablero colegiado: el color ya no es el del servicio (ese va en su chip con la abreviatura):
 *   programada (también autorizada o en sala propia) pizarra; propuesta morada.
 * - En los dos: operada (cerrada como realizada) verde; suspendida roja; cancelada roja y tachada.
 *
 * Cada tono es un token del sistema (`--color-cirugia-<tono>`, globals.css, claro y oscuro). El
 * estado nunca depende solo del color: operada, suspendida y cancelada llevan además su icono con
 * burbuja y su palabra en la etiqueta accesible. Lógica pura.
 */

import type { CirugiaTablero } from "./tipos";

export type TonoEvento =
  "piso" | "externa" | "programada" | "propuesta" | "operada" | "suspendida" | "cancelada";

/** El resultado de la cirugía que se dice con palabra e icono (no solo con color). */
export type ResultadoEvento = "operada" | "suspendida" | "cancelada";

export const ETIQUETA_RESULTADO: Record<ResultadoEvento, string> = {
  operada: "Operada",
  suspendida: "Suspendida",
  cancelada: "Cancelada",
};

/** Icono del sistema de cada resultado (el mismo del cierre registrado). */
export const ICONO_RESULTADO = {
  operada: "cheque",
  suspendida: "pausa",
  cancelada: "cruz",
} as const satisfies Record<ResultadoEvento, string>;

/** Operada, suspendida o cancelada; null si todavía no tiene resultado. */
export function resultadoDe(c: Pick<CirugiaTablero, "estado">): ResultadoEvento | null {
  switch (c.estado) {
    case "realizada":
      return "operada";
    case "suspendida":
      return "suspendida";
    case "cancelada":
      return "cancelada";
    default:
      return null;
  }
}

/** El tono del evento: su resultado si ya lo tiene; si no, el origen («Mi servicio») o el estado. */
export function tonoEvento(
  c: Pick<CirugiaTablero, "estado" | "origen">,
  modo: "servicio" | "colegiado",
): TonoEvento {
  const r = resultadoDe(c);
  if (r) return r;
  if (modo === "colegiado") return c.estado === "propuesta" ? "propuesta" : "programada";
  return c.origen === "piso" ? "piso" : "externa";
}
