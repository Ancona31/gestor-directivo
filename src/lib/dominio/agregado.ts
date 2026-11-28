/**
 * Agregado médico del IMSS (especificación del censo §3): un dígito del 1 al 6, sexo (M o F),
 * año de nacimiento en 4 dígitos y régimen de dos letras (OR, ES o PE). Ejemplo: "1M1990OR".
 * Distingue al titular de sus beneficiarios bajo el mismo NSS. De él se proponen sexo, año de
 * nacimiento y la edad aproximada.
 *
 * Equivale a `app.agregado_valido`, `app.agregado_sexo` y `app.agregado_anio` en SQL (0016).
 * Única diferencia: aquí un año futuro se rechaza con motivo "anio" (necesita la fecha de hoy);
 * en SQL la restricción de tabla no puede depender de la fecha, así que el año futuro lo
 * rechaza app.fn_ingresar_paciente.
 */
import type { Sexo } from "./curp";
import { fechaMerida } from "./fechas";

export type Regimen = "OR" | "ES" | "PE";

export type MotivoAgregadoInvalido = "vacio" | "formato" | "anio";

export type ResultadoAgregado =
  | {
      valido: true;
      agregado: string;
      /** Dígito 1–6 del agregado. */
      digito: number;
      /** 'M' masculino, 'F' femenino (mismas letras que las columnas del proyecto). */
      sexo: Sexo;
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

/** Año en curso en Mérida. */
function anioMerida(instante = new Date()): number {
  return Number(fechaMerida(instante).slice(0, 4));
}

/** Mayúsculas, sin espacios ni guiones. No valida. */
export function normalizarAgregado(entrada: string): string {
  return entrada.replace(/[\s-]/g, "").toUpperCase();
}

/**
 * Valida un agregado y extrae dígito, sexo, año de nacimiento y régimen. `anioActual` acota el
 * año de nacimiento (por omisión, el año en curso en Mérida; pásalo explícito en pruebas).
 */
export function validarAgregado(entrada: string, anioActual = anioMerida()): ResultadoAgregado {
  const agregado = normalizarAgregado(entrada);
  if (agregado === "") return { valido: false, motivo: "vacio", mensaje: MENSAJES.vacio };
  const m = FORMATO.exec(agregado);
  if (!m) return { valido: false, motivo: "formato", mensaje: MENSAJES.formato };
  const anio = Number(m[3]);
  if (anio < 1900 || anio > anioActual) {
    return { valido: false, motivo: "anio", mensaje: MENSAJES.anio };
  }
  return {
    valido: true,
    agregado,
    digito: Number(m[1]),
    sexo: m[2] as Sexo,
    anioNacimiento: anio,
    regimen: m[4] as Regimen,
  };
}

/**
 * Edad propuesta cuando no hay fecha de nacimiento: año de la referencia (en Mérida) menos
 * el año del agregado. Es aproximada (±1 año: no se conoce el día de nacimiento). La misma
 * cuenta hace app.fn_ingresar_paciente.
 */
export function edadAproximada(
  anioNacimiento: number,
  referencia: Date | string = new Date(),
): number {
  const fecha = typeof referencia === "string" ? referencia : fechaMerida(referencia);
  return Number(fecha.slice(0, 4)) - anioNacimiento;
}
