/**
 * Agregado médico del IMSS: distingue al titular de sus beneficiarios con el mismo NSS.
 * Formato: un dígito del 1 al 6 · sexo (M o F) · año de nacimiento (4 dígitos) ·
 * régimen (OR, ES o PE). Ejemplo: `1M1990OR`.
 * Idéntico a `app.agregado_valido`, `app.agregado_sexo` y `app.agregado_anio` en SQL (0016).
 */
import type { Sexo } from "./curp";
import { fechaMerida } from "./fechas";

export type Regimen = "OR" | "ES" | "PE";

export type MotivoAgregadoInvalido = "vacio" | "formato";

export type ResultadoAgregado =
  | {
      valido: true;
      agregado: string;
      /** M masculino, F femenino (mismas letras que las columnas del proyecto). */
      sexo: Sexo;
      anioNacimiento: number;
      regimen: Regimen;
    }
  | { valido: false; motivo: MotivoAgregadoInvalido; mensaje: string };

const MENSAJES: Record<MotivoAgregadoInvalido, string> = {
  vacio: "El agregado está vacío.",
  formato:
    "El agregado debe ser un dígito del 1 al 6, M o F, el año de nacimiento y OR, ES o PE (ejemplo: 1M1990OR).",
};

const ESTRUCTURA = /^[1-6]([MF])((?:19|20)\d{2})(OR|ES|PE)$/;

/** Mayúsculas y sin espacios. No valida. */
export function normalizarAgregado(entrada: string): string {
  return entrada.replace(/\s/g, "").toUpperCase();
}

/** Valida un agregado y extrae sexo, año de nacimiento y régimen. */
export function validarAgregado(entrada: string): ResultadoAgregado {
  const agregado = normalizarAgregado(entrada);
  if (agregado === "") return { valido: false, motivo: "vacio", mensaje: MENSAJES.vacio };
  const m = ESTRUCTURA.exec(agregado);
  if (!m) return { valido: false, motivo: "formato", mensaje: MENSAJES.formato };
  return {
    valido: true,
    agregado,
    sexo: m[1] as Sexo,
    anioNacimiento: Number(m[2]),
    regimen: m[3] as Regimen,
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
