/**
 * Casos de uso del panel de personas de la colegiada (E4C, 0991) con el cliente que se reciba:
 * validan la forma, llaman a la base y traducen su error. No conocen Next (ni cookies ni refresco):
 * las acciones de `src/lib/servidor/quirofano/personas-colegiada.ts` les pasan el cliente de la
 * sesión. La base comprueba al moderador y su unidad (nunca vienen del llamador). El alta en bloque
 * necesita códigos de la clave de servicio y se queda en la acción; aquí viven sus tipos y la
 * traducción de errores que comparte.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { choqueDeError, type Choque } from "@/lib/dominio/guardado";
import type { PersonaVista } from "@/lib/dominio/quirofano/choque-persona";
import type { Json } from "@/tipos/bd";
import type { VistoYClave } from "./colegiada-enlace";
import { vistoYClaveValidos } from "./mesa/comun";
import {
  personaDeLaBase,
  type Envio,
  type PersonaColegiada,
} from "@/lib/dominio/quirofano/colegiada-personas";

/** `choque`: otra persona ya cambió ese dato; qué hay, quién y cuándo (1469). */
export type Fallo = { ok: false; error: string; choque?: Choque | null };
export const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
export const SIN_MODERADOR =
  "Solo el moderador de la colegiada. Si tu sesión terminó, vuelve a entrar.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function fallo(error: { code?: string; message?: string } | null): Fallo {
  const m = error?.message?.trim() ?? "";
  switch (codigoDeSqlstate(error?.code)) {
    case "sin_permiso":
      return { ok: false, error: SIN_MODERADOR };
    case "conflicto_version":
      return {
        ok: false,
        error: "Alguien cambió a esta persona mientras la veías. Vuelve a cargar.",
      };
    case "no_encontrado":
      return { ok: false, error: "Esa persona ya no está en la colegiada." };
    case "dato_invalido":
    case "regla":
      return {
        ok: false,
        error: m
          ? `${m.charAt(0).toUpperCase()}${m.slice(1)}${/[.!?]$/.test(m) ? "" : "."}`
          : NO_SE_PUDO,
      };
    default:
      return { ok: false, error: NO_SE_PUDO };
  }
}

export interface PersonaNueva {
  nombre: string;
  cargo: string | null;
  servicioHospitalId: string;
  papel?: "medico" | "asistente";
  correo?: string | null;
  telegram?: string | null;
}

export interface HojaDeCodigos {
  personaId: string;
  nombre: string;
  codigo: string;
  venceEn: string;
}

export interface CambiosPersona {
  nombre?: string;
  papel?: "medico" | "asistente";
  cargo?: string | null;
  servicioHospitalId?: string;
  correo?: string | null;
  telegram?: string | null;
  envio?: Envio;
}

/** Guarda lo que cambió de una persona (cada campo al soltarlo). Devuelve la persona como quedó. */
export async function guardarPersona(
  cliente: ClienteSupabase,
  personalId: string,
  cambios: CambiosPersona,
  version: number | null,
  /** Lo que se toca, como se veía. */
  x: VistoYClave<Partial<PersonaVista>> = {},
): Promise<{ ok: true; persona: PersonaColegiada } | Fallo> {
  if (!UUID.test(personalId) || !vistoYClaveValidos(x))
    return { ok: false, error: "Revisa los datos." };
  const d: Record<string, string | null> = {};
  if (cambios.nombre !== undefined) d.nombre = String(cambios.nombre).slice(0, 200);
  if (cambios.papel !== undefined) d.papel = cambios.papel;
  if (cambios.cargo !== undefined)
    d.cargo = cambios.cargo ? String(cambios.cargo).slice(0, 200) : "";
  if (cambios.servicioHospitalId !== undefined) {
    if (!UUID.test(cambios.servicioHospitalId)) return { ok: false, error: "Elige su servicio." };
    d.servicio_hospital_id = cambios.servicioHospitalId;
  }
  if (cambios.correo !== undefined)
    d.correo = cambios.correo ? String(cambios.correo).slice(0, 260) : "";
  if (cambios.telegram !== undefined)
    d.telegram = cambios.telegram ? String(cambios.telegram).slice(0, 40) : "";
  if (cambios.envio !== undefined) d.envio = cambios.envio;
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_persona_colegiada", {
    p_personal: personalId,
    p_datos: d,
    p_version: version ?? undefined,
    p_visto: x.visto as Json | undefined,
    p_clave: x.clave,
  });
  if (error || !data) {
    const choque = error && choqueDeError(error);
    return { ...fallo(error), ...(choque && { choque }) };
  }
  return { ok: true, persona: personaDeLaBase(data) };
}

/** «Quitar»: deja de entrar a la colegiada y de recibir el enlace. Lo que hizo queda. */
export async function quitarPersona(
  cliente: ClienteSupabase,
  personalId: string,
): Promise<{ ok: true } | Fallo> {
  if (!UUID.test(personalId)) return { ok: false, error: "Revisa los datos." };
  const { error } = await cliente
    .schema("app")
    .rpc("fn_quitar_persona_colegiada", { p_personal: personalId });
  if (error) return fallo(error);
  return { ok: true };
}
