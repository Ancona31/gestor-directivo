/**
 * Un solo contrato de resultado y errores (docs/auditoria-arquitectura.md §4.3 y §6, punto 7).
 *
 * Esta es la ÚNICA pieza que traduce un error de PostgREST/Postgres (`{ code, message, hint,
 * details }`) a un código de dominio estable. Solo CLASIFICA: el texto que ve la persona lo sigue
 * decidiendo cada zona (piso, Quirófano, jefatura), porque cada una tiene su voz y sus mensajes.
 *
 * Dos niveles:
 *   - `codigoDeSqlstate(code)`: solo el SQLSTATE, sin mirar la pista. Para quien hoy decide con un
 *     `switch (error.code)`.
 *   - `clasificarError(error)`: la pista (`hint`) primero y luego el SQLSTATE. Es la clasificación
 *     que usaba el censo (`errorCenso`), ahora común.
 *
 * Sin Next y sin pantallas (lo vigila scripts/verificar-capas.mjs).
 */
import { yaHechoDeHint } from "@/lib/dominio/censo/ya-hecho";

/** El error tal como llega de supabase-js (PostgREST) o de una función de la base. */
export interface ErrorDeBase {
  code?: string | null;
  message?: string | null;
  hint?: string | null;
  details?: string | null;
}

/**
 * Códigos de dominio. Los nueve primeros son los del censo (`CodigoErrorCenso`); los demás se
 * agregaron para cubrir a Quirófano y a la jefatura sin que tengan que mirar el SQLSTATE:
 *   - `repetido`: 23505 (unique_violation) sin pista. Configuración de Quirófano lo contesta como
 *     «repetido» y la jefatura como «ya hay alguien con esa matrícula». El censo lo sigue llamando
 *     `cama_ocupada` (su único `unique` del mundo real que la persona puede chocar).
 *   - `traslape`: 23P01 (exclusion_violation). La jefatura lo contesta «Ya tiene una ausencia en
 *     esas fechas».
 *   - `sesion`: no hay sesión vigente; se sabe ANTES de tocar la base (la acción no encontró
 *     sesión). La base no lo distingue de `sin_permiso`, así que `clasificarError` nunca lo da.
 *   - `red`: no hubo respuesta de la base (excepción que no es un error de la base). Tampoco lo da
 *     `clasificarError`: lo pone quien atrapa la excepción.
 */
export type CodigoError =
  | "dato_invalido"
  | "sin_permiso"
  | "no_encontrado"
  | "regla"
  | "cama_ocupada"
  | "conflicto_version"
  | "cuota_adjuntos"
  /** Otra persona ya lo cerró o ya cumplió su primer tiempo (0591): aviso amable, no error. */
  | "ya_hecho"
  | "repetido"
  | "traslape"
  | "sesion"
  | "red"
  | "desconocido";

/**
 * Pistas que vuelven «regla» lo que la base manda como 42501 (o con otro SQLSTATE): es permiso del
 * papel o una regla de negocio, no de la sesión; la sesión sigue sirviendo.
 *   solo_residentes (0185) · otra_guardia (0187) · sin_nombre (0252: el dispositivo no eligió su
 *   nombre) · no_completa (0401/1000) · serie_repetida, falta_foto, serie_terminada (0599).
 */
export const PISTAS_DE_REGLA: ReadonlySet<string> = new Set([
  "solo_residentes",
  "otra_guardia",
  "sin_nombre",
  "no_completa",
  "serie_repetida",
  "falta_foto",
  "serie_terminada",
]);

/**
 * Solo el SQLSTATE, sin pista:
 *   22023, 23514, 22P02 dato inválido · 42501 sin permiso · P0002 no encontrado · P0001 regla ·
 *   40001 conflicto de versión · 23505 repetido · 23P01 traslape · lo demás (o sin código)
 *   desconocido.
 */
export function codigoDeSqlstate(code: string | null | undefined): CodigoError {
  switch (code) {
    case "22023":
    case "23514":
    case "22P02":
      return "dato_invalido";
    case "42501":
      return "sin_permiso";
    case "P0002":
      return "no_encontrado";
    case "P0001":
      return "regla";
    case "40001":
      return "conflicto_version";
    case "23505":
      return "repetido";
    case "23P01":
      return "traslape";
    default:
      return "desconocido";
  }
}

/**
 * Pista primero, luego SQLSTATE (el orden importa):
 *   ya_cerrado / ya_avanzado → ya_hecho (0591) · cama_ocupada → cama_ocupada ·
 *   conflicto_version o 40001 → conflicto_version · cuota_adjuntos → cuota_adjuntos (ronda 3) ·
 *   `PISTAS_DE_REGLA` → regla · y si no, `codigoDeSqlstate`.
 */
export function clasificarError(error: ErrorDeBase): CodigoError {
  const pista = error.hint;
  if (yaHechoDeHint(pista)) return "ya_hecho";
  if (pista === "cama_ocupada") return "cama_ocupada";
  if (pista === "conflicto_version" || error.code === "40001") return "conflicto_version";
  if (pista === "cuota_adjuntos") return "cuota_adjuntos";
  if (pista != null && PISTAS_DE_REGLA.has(pista)) return "regla";
  return codigoDeSqlstate(error.code);
}

/** La parte fallida del contrato: el código estable y el texto que decidió la zona. */
export interface Fallo<C extends string = CodigoError> {
  ok: false;
  codigo: C;
  error: string;
}

/**
 * El resultado común: el valor, o el fallo con su código y su texto. `C` deja a una zona usar su
 * propia unión de códigos (más gruesa) mientras migra; `Extra` agrega campos al fallo (p. ej.
 * `parcial` del ingreso).
 */
export type Resultado<
  T = undefined,
  C extends string = CodigoError,
  Extra extends object = Record<never, never>,
> = { ok: true; valor: T } | (Fallo<C> & Extra);

/** Éxito con su valor. */
export function conValor<T>(valor: T): { ok: true; valor: T } {
  return { ok: true, valor };
}

/** Fallo con su código y su texto. */
export function conError<C extends string>(codigo: C, error: string): Fallo<C> {
  return { ok: false, codigo, error };
}
