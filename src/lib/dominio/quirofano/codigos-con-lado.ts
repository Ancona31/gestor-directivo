/**
 * Los diagnósticos (CIE-10) en los que Quirófano avisa «No dice de qué lado» (Ángel, 26-dic-2026:
 * «Propuesta 1 con aviso» y «Aprobar la lista»). La ÚNICA lista es codigos-con-lado.json, por grupos y
 * con los códigos exactos; se explica en docs/especificacion/quirofano-codigos-con-lado.md.
 *
 * Es aparte de cat_diagnosticos.admite_lado a propósito: aquella hace que Piso PREGUNTE el lado y no
 * se toca. Esta solo avisa en Quirófano y nunca bloquea.
 */
import grupos from "./codigos-con-lado.json";

/** La lista, por grupos (los códigos van separados por un espacio). */
export const GRUPOS_CON_LADO: readonly { grupo: string; codigos: string }[] = grupos;

const CON_LADO: ReadonlySet<string> = new Set(grupos.flatMap((g) => g.codigos.split(" ")));

/** ¿Conviene decir de qué lado con este diagnóstico? */
export function ameritaLado(cie10: string | null | undefined): boolean {
  return CON_LADO.has((cie10 ?? "").trim().toUpperCase());
}
