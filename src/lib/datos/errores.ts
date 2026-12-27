/**
 * Un solo contrato de resultado y errores (docs/auditoria-arquitectura.md §4.3 y §6, punto 7).
 *
 * Esta es la ÚNICA pieza que traduce un error de PostgREST/Postgres (`{ code, message, hint,
 * details }`) a un código de dominio estable. Solo CLASIFICA: el texto que ve la persona lo sigue
 * decidiendo cada zona (piso, Quirófano, jefatura), porque cada una tiene su voz y sus mensajes.
 *
 * Dos niveles:
 *   - `codigoDeSqlstate(code)`: solo el SQLSTATE, sin mirar la pista. Para quien hoy decide con un
 *     `switch (error.code)` (Quirófano).
 *   - `clasificarError(error)`: la pista (`hint`) primero y luego el SQLSTATE. Es la clasificación
 *     que usaba el censo (`errorCenso`), ahora común.
 *
 * Los códigos comunes son finos a propósito (p. ej. `dato_invalido`, `restriccion` y `formato` por
 * separado). Cada zona los mapea a los suyos con su propio mapeador, como `codigoCenso` en
 * src/lib/datos/censo/errores.ts, que vuelve a juntar los tres en `dato_invalido`; así una zona
 * puede distinguir lo que otra junta sin que la pieza común cambie.
 *
 * `Resultado` y `Fallo` son una forma disponible, no el destino obligado: el piso los usa (salidas e
 * ingreso), pero Quirófano devuelve su propio `mensaje`/`campo`/`pista`/`codigo` y la jefatura no
 * lleva `codigo`. Apoyarse en esta pieza no cambia lo que reciben sus pantallas.
 *
 * Sin Next y sin pantallas (lo vigila scripts/verificar-capas.mjs). Las pistas que comparte con el
 * dominio (`PISTA_YA_CERRADO`, `PISTA_YA_AVANZADO`) viven en src/lib/dominio/pistas.ts, archivo
 * neutro y puro: esta pieza no importa del dominio del censo.
 */
import { PISTA_YA_AVANZADO, PISTA_YA_CERRADO } from "@/lib/dominio/pistas";

export { PISTA_YA_AVANZADO, PISTA_YA_CERRADO };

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
 *   - `restriccion`: 23514 (check_violation) y `formato`: 22P02 (invalid_text_representation, p.
 *     ej. un uuid mal formado). Van aparte de `dato_invalido` (del censo), que queda solo para
 *     22023 (invalid_parameter_value, el que lanzan las funciones de la base con su mensaje en
 *     llano), porque varias zonas los contestan distinto: Quirófano deja 23514 y 22P02 en su «No se
 *     pudo». El censo los vuelve a juntar en `dato_invalido` (`codigoCenso`).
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
  /** Dos guardados chocaron y la base soltó uno sin guardar nada: repetirlo es seguro (1376). */
  | "reintentar"
  | "repetido"
  | "traslape"
  | "restriccion"
  | "formato"
  | "sesion"
  | "red"
  | "desconocido";

/**
 * Pistas que vuelven «regla» lo que la base manda como 42501 (o con otro SQLSTATE): es permiso del
 * papel o una regla de negocio, no de la sesión; la sesión sigue sirviendo.
 *   solo_residentes (0185) · otra_guardia (0187) · sin_nombre (0252: el dispositivo no eligió su
 *   nombre) · no_completa (0401/1000) · serie_repetida, falta_foto, serie_terminada (0599) ·
 *   pasado_el_corte (1376: después de las 07:00 solo el jefe regresa un egreso).
 */
export const PISTAS_DE_REGLA: ReadonlySet<string> = new Set([
  "solo_residentes",
  "otra_guardia",
  "sin_nombre",
  "no_completa",
  "serie_repetida",
  "falta_foto",
  "serie_terminada",
  "pasado_el_corte",
]);

/**
 * Solo el SQLSTATE, sin pista:
 *   22023 dato inválido · 23514 restricción · 22P02 formato · 42501 sin permiso · P0002 no
 *   encontrado · P0001 regla · PT409 conflicto de versión · 23505 repetido · 23P01 traslape ·
 *   40P01 reintentar · lo demás (o sin código) desconocido. Cada SQLSTATE da un código distinto (salvo 40001, abajo):
 *   decidir por el código común es lo mismo que decidir por el SQLSTATE.
 *
 * PT409 (1307) es el choque que avisan nuestras funciones; PostgREST lo contesta como 409. Antes era
 * 40001, que PostgREST anterior a la 16 repite sin fin. 40001 sigue aquí por el que lanza Postgres
 * solo (dos transacciones serializables que chocan): para la persona es lo mismo. En SQL nuevo, PT409.
 */
export function codigoDeSqlstate(code: string | null | undefined): CodigoError {
  switch (code) {
    case "22023":
      return "dato_invalido";
    case "23514":
      return "restriccion";
    case "22P02":
      return "formato";
    case "42501":
      return "sin_permiso";
    case "P0002":
      return "no_encontrado";
    case "P0001":
      return "regla";
    case "PT409":
    case "40001":
      return "conflicto_version";
    case "40P01":
      return "reintentar";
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
 *   conflicto_version, PT409 o 40001 → conflicto_version · cuota_adjuntos → cuota_adjuntos (ronda 3) ·
 *   `PISTAS_DE_REGLA` → regla · y si no, `codigoDeSqlstate`.
 */
export function clasificarError(error: ErrorDeBase): CodigoError {
  const pista = error.hint;
  if (pista === PISTA_YA_CERRADO || pista === PISTA_YA_AVANZADO) return "ya_hecho";
  if (pista === "cama_ocupada") return "cama_ocupada";
  if (pista === "conflicto_version" || error.code === "PT409" || error.code === "40001")
    return "conflicto_version";
  if (pista === "cuota_adjuntos") return "cuota_adjuntos";
  if (pista != null && PISTAS_DE_REGLA.has(pista)) return "regla";
  return codigoDeSqlstate(error.code);
}

/**
 * ¿La base no contestó? Sin código (se cayó la red entre el servidor y ella), PGRST00x (PostgREST no la alcanza), 08xxx y
 * 57P0x (se cortó esa conexión). No se sabe si el guardado quedó: se repite con la misma clave, no se dice que falló.
 */
export function baseNoContesto(code: string | null | undefined): boolean {
  return !code || /^(PGRST00|08|57P0)/.test(code);
}

/** La función aún no está en la base: la app se publicó antes que su migración. */
export const faltaLaFuncion = (code: string | null | undefined): boolean => code === "PGRST202";

/**
 * Corre `pedir` y, si la base lo soltó por un bloqueo mutuo, una vez más. Es seguro con cualquier guardado: cada llamada a una
 * función de la base es una sola transacción, y en ese caso no quedó nada de ella.
 */
export async function conUnReintento<R extends { error: ErrorDeBase | null }>(
  pedir: () => PromiseLike<R>,
): Promise<R> {
  const r = await pedir();
  return codigoDeSqlstate(r.error?.code) === "reintentar" ? pedir() : r;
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
