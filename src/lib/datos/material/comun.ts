import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate, type ErrorDeBase } from "@/lib/datos/errores";
import type * as jefatura from "@/lib/datos/jefatura/comun";
import type { Json } from "@/tipos/bd";
import { choqueDeError, type Choque, type Visto } from "@/lib/dominio/guardado";

/**
 * Piezas comunes de los casos de uso de Material (Configuración › Material). Sin Next: cada caso
 * recibe el `cliente` y datos planos, valida lo que llega y devuelve una `Salida` (el resultado y si
 * quien llama debe refrescar). La unidad y el servicio nunca se reciben: la base los saca de la
 * sesión y vuelve a exigir la jefatura (app.exigir_jefatura_de_material).
 */
export type { ClienteSupabase };
/**
 * Como el de la jefatura; si otra persona cambió antes el mismo dato, además dice qué hay, quién y cuándo (`choque`).
 * `viejo`: cambió y la base no dice qué (con la protección apagada, 1357). Hay que releer, y guardar de nuevo lleva otra clave.
 */
export type Resultado<T = undefined> =
  { ok: true; valor: T } | { ok: false; error: string; choque?: Choque; viejo?: true };
export interface Salida<T = undefined> extends Omit<jefatura.Salida<T>, "resultado"> {
  resultado: Resultado<T>;
}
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

/** Lo que acompaña a un guardado: lo que se vio al abrir y la clave contra repetidos (`useVisto`). */
export interface ConVisto<T extends object> {
  visto: Visto<T>;
  clave: string;
}
/** Los parámetros de la base para esos dos; null si no llegaron bien. */
export function vistoYClave(g: unknown): { p_visto: Json; p_clave: string } | null {
  if (!g || typeof g !== "object") return null;
  const { visto, clave } = g as Record<string, unknown>;
  if (!visto || typeof visto !== "object" || Array.isArray(visto) || !esId(clave)) return null;
  return { p_visto: visto as Json, p_clave: clave };
}

/** Igual, para lo que también se da de alta con la misma función: al crear no hay nada visto, solo la clave. */
export function vistoYClaveDe(
  id: unknown,
  g: { visto: unknown; clave: unknown } | null,
): { p_visto?: Json; p_clave?: string } | null {
  if (id !== null) return vistoYClave(g);
  return esId(g?.clave) ? { p_clave: g.clave } : {};
}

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

/** Error al escribir: si alguien cambió lo mismo antes, dice qué hay (si la base lo contestó) y se recarga lo vigente. */
export function fallo(error: ErrorDeBase, texto: string): Salida<never> {
  const choque = choqueDeError(error);
  const cambio = codigoDeSqlstate(error.code) === "conflicto_version";
  return {
    resultado: {
      ok: false,
      error: texto,
      ...(choque ? { choque } : cambio ? { viejo: true as const } : {}),
    },
    refrescar: cambio,
  };
}

/**
 * Igual, para lo que se llena en un panel: con choque dice `deChoque` y no se refresca, para que quien
 * captura elija cuál queda con lo suyo a la vista.
 */
export function falloConChoque(error: ErrorDeBase, deChoque: string, texto: string): Salida<never> {
  const f = fallo(error, texto);
  return !f.resultado.ok && f.resultado.choque
    ? { resultado: { ...f.resultado, error: deChoque }, refrescar: false }
    : f;
}
