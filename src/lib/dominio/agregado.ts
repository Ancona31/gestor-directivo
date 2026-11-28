/**
 * Agregado médico del IMSS (especificación del censo §3): un dígito del 1 al
 * 6, sexo (M o F), año de nacimiento en 4 dígitos y régimen de dos letras
 * (OR, ES o PE). Ejemplo: "1M1990OR". Distingue al titular de sus
 * beneficiarios bajo el mismo NSS. De él se proponen sexo y año de nacimiento.
 */

export type Regimen = "OR" | "ES" | "PE";

export type MotivoAgregadoInvalido = "vacio" | "formato" | "anio";

export type ResultadoAgregado =
  | {
      valido: true;
      agregado: string;
      /** Dígito 1–6 del agregado. */
      digito: number;
      /** 'M' masculino, 'F' femenino (columnas del proyecto). */
      sexo: "M" | "F";
      anioNacimiento: number;
      regimen: Regimen;
    }
  | { valido: false; motivo: MotivoAgregadoInvalido; mensaje: string };

const MENSAJES: Record<MotivoAgregadoInvalido, string> = {
  vacio: "El agregado está vacío.",
  formato: "El agregado debe verse así: 1M1990OR (dígito 1–6, M o F, año, OR/ES/PE).",
  anio: "El año de nacimiento del agregado no es posible.",
};

const FORMATO = /^([1-6])([MF])(\d{4})(OR|ES|PE)$/;

/** Mayúsculas, sin espacios ni guiones. No valida. */
export function normalizarAgregado(entrada: string): string {
  return entrada.replace(/[\s-]/g, "").toUpperCase();
}

/**
 * Valida un agregado. `anioActual` acota el año de nacimiento (por omisión,
 * el año UTC en curso; pásalo explícito en pruebas).
 */
export function validarAgregado(entrada: string, anioActual = new Date().getUTCFullYear()): ResultadoAgregado {
  const agregado = normalizarAgregado(entrada);
  if (agregado === "") return { valido: false, motivo: "vacio", mensaje: MENSAJES.vacio };
  const m = FORMATO.exec(agregado);
  if (!m) return { valido: false, motivo: "formato", mensaje: MENSAJES.formato };
  const anio = Number(m[3]);
  if (anio < 1900 || anio > anioActual) return { valido: false, motivo: "anio", mensaje: MENSAJES.anio };
  return {
    valido: true,
    agregado,
    digito: Number(m[1]),
    sexo: m[2] as "M" | "F",
    anioNacimiento: anio,
    regimen: m[4] as Regimen,
  };
}
