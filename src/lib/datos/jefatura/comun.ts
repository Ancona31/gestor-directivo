import { SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { jefeVigente } from "@/lib/datos/sesion";
import { choqueDeError, quienLoCambio, quienYCuando, type Choque } from "@/lib/dominio/guardado";

/**
 * Piezas comunes de los casos de uso de la jefatura (docs/auditoria-arquitectura.md §6, punto 4).
 * Sin Next: cada caso recibe la sesión del jefe ya armada (`SesionJefe`) y devuelve una `Salida`,
 * que lleva el `Resultado` que ve el navegador y si la acción debe refrescar la pantalla. La
 * unidad y el servicio salen solo de `s.jefe` (la sesión); la RLS sigue siendo la barrera.
 */

/**
 * `choque`: otra persona cambió antes el mismo dato (qué hay, quién y cuándo), para la tarjeta. `viejo`: también lo
 * cambió, pero no hay un dato que enseñar (se retiró, se dio de baja): el error ya lo dice y volver a guardar es otro
 * guardado, con otra clave. `confirmar`: no se guardó; falta que digan si se trata de esta persona.
 */
export type Resultado<T = undefined> =
  | { ok: true; valor: T }
  | {
      ok: false;
      error: string;
      choque?: Choque;
      viejo?: true;
      confirmar?: { id: string; nombre: string };
    };

/** Lo que devuelve un caso de uso: el resultado tal cual y si quien llama debe refrescar. */
export interface Salida<T = undefined> {
  resultado: Resultado<T>;
  refrescar: boolean;
}

export interface SesionJefe {
  cliente: ClienteSupabase;
  jefe: NonNullable<Awaited<ReturnType<typeof jefeVigente>>>;
}

/** Sesión del jefe sobre un cliente dado; null si no hay jefe vigente; aparte, si no se pudo leer. */
export async function comprobarJefe(
  cliente: ClienteSupabase,
): Promise<SesionJefe | null | typeof SIN_COMPROBAR> {
  const j = await comprobar(jefeVigente(cliente));
  return j && j !== SIN_COMPROBAR ? { cliente, jefe: j } : j;
}

/** Como `comprobarJefe`, para quien aún no distingue «no se pudo leer» de «no hay jefe» (null). */
export async function sesionDeJefe(cliente: ClienteSupabase): Promise<SesionJefe | null> {
  const s = await comprobarJefe(cliente);
  return s === SIN_COMPROBAR ? null : s;
}

export const CHOQUE =
  "Alguien cambió esto al mismo tiempo. Se recargó: revisa y vuelve a intentarlo.";

export const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Éxito: siempre refresca. */
export function bien<T>(valor: T): Salida<T> {
  return { resultado: { ok: true, valor }, refrescar: true };
}

/** Error sin refresco (validación, permiso, falla de la base). */
export function mal(error: string): Salida<never> {
  return { resultado: { ok: false, error }, refrescar: false };
}

/** Error que además recarga la pantalla (choque de versión: lo que se ve ya no es lo vigente). */
export function malRefrescando(error: string): Salida<never> {
  return { resultado: { ok: false, error }, refrescar: true };
}

/** Si la base avisó que otra persona lo cambió antes, la respuesta con ese choque o, sin dato, `viejo`; si no, null. */
export function malPorChoque(error: {
  hint?: string | null;
  details?: string | null;
}): Salida<never> | null {
  const choque = choqueDeError(error);
  if (choque) return { resultado: { ok: false, error: CHOQUE, choque }, refrescar: true };
  if (error.hint !== "conflicto_version") return null;
  const cambio = quienLoCambio(error);
  const texto = cambio ? CHOQUE.replace(".", ` (${quienYCuando(cambio)}).`) : CHOQUE;
  return { resultado: { ok: false, error: texto, viejo: true }, refrescar: true };
}

/**
 * Texto de la jefatura para un error de la base. Clasifica la pieza común (src/lib/datos/errores.ts,
 * `codigoDeSqlstate`); el texto es de la jefatura.
 */
export function mensajeDeBase(error: {
  code?: string;
  message: string;
  hint?: string | null;
  details?: string | null;
}): string {
  const codigo = codigoDeSqlstate(error.code);
  // No se da de alta otra vez: es la misma persona (1465).
  if (error.hint === "matricula_de_suplente")
    return `Esa matrícula es de ${error.details}, suplente de fuera. En Personas y acceso abre su ficha y ponle turno: queda como médico de base con su historial.`;
  if (codigo === "repetido" && error.message.includes("matricula"))
    return "Ya hay alguien con esa matrícula en la unidad.";
  if (codigo === "traslape") return "Ya tiene una ausencia en esas fechas.";
  if (codigo === "sin_permiso") return "No tienes permiso para este cambio.";
  return "No se pudo guardar. Vuelve a intentarlo.";
}
