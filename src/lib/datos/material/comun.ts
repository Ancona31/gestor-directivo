import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate, type ErrorDeBase } from "@/lib/datos/errores";
import type { Resultado, Salida } from "@/lib/datos/jefatura/comun";
import type { Choque } from "@/lib/dominio/guardado";

/**
 * Piezas comunes de los casos de uso de Material (Configuración › Material). Sin Next: cada caso
 * recibe el `cliente` y datos planos, valida lo que llega y devuelve una `Salida` (el resultado y si
 * quien llama debe refrescar). La unidad y el servicio nunca se reciben: la base los saca de la
 * sesión y vuelve a exigir la jefatura (app.exigir_jefatura_de_material).
 */
export type { ClienteSupabase, Resultado, Salida };
/** Un guardado que puede chocar con lo que otra persona acaba de poner. */
export type ResultadoConChoque<T = undefined> =
  { ok: true; valor: T } | { ok: false; error: string; choque?: Choque };
export { bien, mal, malRefrescando } from "@/lib/datos/jefatura/comun";

export const SIN_SESION = "Tu sesión de jefe terminó. Vuelve a entrar.";
export const DATOS = "Datos inválidos. Recarga la página.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export const esVersion = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0;
export const textoDe = (v: unknown): string => (typeof v === "string" ? v : "");
/** Los tipos generados no dicen que un parámetro acepta nulo. */
export const nulo = <T>(v: T | null): T => v as T;

/** Lectura: el resultado tal cual, sin refrescar. */
export const lectura = <T>(resultado: Resultado<T>): Salida<T> => ({ resultado, refrescar: false });
/** Tras escribir: se refresca aunque la relectura haya fallado (el cambio ya quedó). */
export const escrito = <T>(resultado: Resultado<T>): Salida<T> => ({ resultado, refrescar: true });

/** Error al leer: sesión terminada o el texto de la zona. */
export function errorAlLeer(error: ErrorDeBase, texto: string): Resultado<never> {
  return {
    ok: false,
    error: codigoDeSqlstate(error.code) === "sin_permiso" ? SIN_SESION : texto,
  };
}

/** Error al escribir: si alguien cambió lo mismo antes, además se recarga lo vigente. */
export function fallo(error: ErrorDeBase, texto: string): Salida<never> {
  return {
    resultado: { ok: false, error: texto },
    refrescar: codigoDeSqlstate(error.code) === "conflicto_version",
  };
}
