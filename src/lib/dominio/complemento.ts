/**
 * El complemento: lo que el médico escribe junto al código CIE (decisión de Ángel, 18-dic-2026).
 *
 * «Lo que se ve en la bitácora es literalmente el complemento»: gonartrosis grado 4 derecha, no el
 * nombre del catálogo. El código (CIE-10 del diagnóstico, CIE-9 de la operación) es para la
 * estadística; el buscador solo sirve para encontrarlo. Por eso el complemento es OBLIGATORIO al
 * capturar. Desde el 26-dic (Ángel) puede ser igual al nombre del código: si así lo dice el médico,
 * así se queda. (El diagnóstico del ingreso de Piso conserva su propia regla en censo/ingreso.ts.)
 *
 * Común a Quirófano y Piso: los TEXTOS de la etiqueta y de la nota, y los mensajes. La regla de
 * validación es la de Piso (censo/diagnostico.ts), que se usa tal cual; la base aplica la misma
 * (app.exigir_complemento, migración 1136) con los mismos mensajes.
 */
import { complementoValido } from "./censo/diagnostico";

/** Qué catálogo acompaña el complemento: CIE-10 (diagnóstico) o CIE-9 (operación). */
export type CatalogoComplemento = "cie10" | "cie9";

/** La etiqueta del campo. */
export const ETIQUETA_COMPLEMENTO = "Complemento";

/**
 * El paréntesis que va junto a la etiqueta: qué es y por qué es obligatorio. El mismo para el
 * diagnóstico y para la operación.
 */
export const EXPLICACION_COMPLEMENTO: Record<CatalogoComplemento, string> = {
  cie10:
    "(obligatorio: escríbelo como lo dices tú; es lo que verán todos en el tablero y en la hoja)",
  cie9: "(obligatorio: escríbelo como lo dices tú; es lo que verán todos en el tablero y en la hoja)",
};

/** La etiqueta completa, en una línea de texto (para lectores de pantalla y pruebas). */
export function etiquetaComplemento(catalogo: CatalogoComplemento): string {
  return `${ETIQUETA_COMPLEMENTO} ${EXPLICACION_COMPLEMENTO[catalogo]}`;
}

/** La línea de ayuda bajo el campo: qué suele llevar. */
export const AYUDA_COMPLEMENTO: Record<CatalogoComplemento, string> = {
  cie10: "Por ejemplo: lado, grado, nivel o clasificación.",
  cie9: "Por ejemplo: técnica, niveles o lado.",
};

/** La nota discreta bajo el código elegido. */
export const NOTA_CODIGO: Record<CatalogoComplemento, string> = {
  cie10: "El código es para la estadística.",
  cie9: "El código es para la estadística.",
};

/** La marca discreta de un registro viejo que no tiene complemento (se muestra el oficial). */
export const SIN_COMPLEMENTO = "Sin complemento";

const QUE: Record<CatalogoComplemento, string> = {
  cie10: "del diagnóstico",
  cie9: "de la operación",
};
const COMO: Record<CatalogoComplemento, string> = {
  cie10: "lado, grado, nivel o clasificación",
  cie9: "técnica, niveles o lado",
};

/**
 * Por qué el complemento no sirve, o null si sirve. La regla es la de Piso, sin duplicarla
 * (src/lib/dominio/censo/diagnostico.ts: `complementoValido`, de 3 a 300 letras), y la misma que
 * aplica la base (app.exigir_complemento).
 */
export function errorComplemento(
  catalogo: CatalogoComplemento,
  texto: string | null | undefined,
): string | null {
  if (complementoValido(texto)) return null;
  const t = (texto ?? "").trim().replace(/\s+/g, " ");
  if (!t)
    return `Falta el complemento ${QUE[catalogo]}: escríbelo como lo dices tú (${COMO[catalogo]}); es lo que verán todos`;
  return t.length < 3
    ? `El complemento ${QUE[catalogo]} es muy corto: escribe al menos 3 letras (${COMO[catalogo]})`
    : `El complemento ${QUE[catalogo]} es muy largo: 300 letras como máximo`;
}

/** ¿El complemento sirve? */
export function complementoCompleto(
  catalogo: CatalogoComplemento,
  texto: string | null | undefined,
): boolean {
  return errorComplemento(catalogo, texto) === null;
}
