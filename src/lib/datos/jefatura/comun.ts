import type { ClienteSupabase } from "@/lib/datos/cookies";
import { jefeVigente } from "@/lib/datos/sesion";

/**
 * Piezas comunes de los casos de uso de la jefatura (docs/auditoria-arquitectura.md §6, punto 4).
 * Sin Next: cada caso recibe la sesión del jefe ya armada (`SesionJefe`) y devuelve una `Salida`,
 * que lleva el `Resultado` que ve el navegador y si la acción debe refrescar la pantalla. La
 * unidad y el servicio salen solo de `s.jefe` (la sesión); la RLS sigue siendo la barrera.
 */

export type Resultado<T = undefined> = { ok: true; valor: T } | { ok: false; error: string };

/** Lo que devuelve un caso de uso: el resultado tal cual y si quien llama debe refrescar. */
export interface Salida<T = undefined> {
  resultado: Resultado<T>;
  refrescar: boolean;
}

export interface SesionJefe {
  cliente: ClienteSupabase;
  jefe: NonNullable<Awaited<ReturnType<typeof jefeVigente>>>;
}

/** Sesión del jefe sobre un cliente dado, o null si no hay jefe vigente (o no se pudo leer). */
export async function sesionDeJefe(cliente: ClienteSupabase): Promise<SesionJefe | null> {
  const j = await jefeVigente(cliente).catch(() => null);
  return j ? { cliente, jefe: j } : null;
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

export function mensajeDeBase(error: { code?: string; message: string }): string {
  if (error.code === "23505" && error.message.includes("matricula"))
    return "Ya hay alguien con esa matrícula en la unidad.";
  if (error.code === "23P01") return "Ya tiene una ausencia en esas fechas.";
  if (error.code === "42501") return "No tienes permiso para este cambio.";
  return "No se pudo guardar. Vuelve a intentarlo.";
}
