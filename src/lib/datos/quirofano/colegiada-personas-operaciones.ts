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
import type { EnlaceNuevo } from "@/lib/datos/quirofano/mesa/enlace-dia";
import { choqueDeError, type Choque, type QuienCambio } from "@/lib/dominio/guardado";
import type { PersonaVista } from "@/lib/dominio/quirofano/choque-persona";
import type { Json } from "@/tipos/bd";
import type { VistoYClave } from "./colegiada-enlace";
import { vistoYClaveValidos } from "./mesa/comun";
import {
  personaDeLaBase,
  type Envio,
  type PersonaColegiada,
} from "@/lib/dominio/quirofano/colegiada-personas";
import type { EnlaceDia, EnlaceVisto } from "@/lib/dominio/quirofano/mesa/enlace-dia";

/** `choque`: otra persona ya cambió ese dato; qué hay, quién y cuándo (1470). `codigo`: cambió, sin decir qué. */
export type Fallo = {
  ok: false;
  error: string;
  codigo?: "conflicto" | "otro";
  choque?: Choque | null;
};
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
        codigo: "conflicto",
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

/** Lo que contesta «Quitar». */
export interface PersonaQuitada {
  ok: true;
  /** Ya la había quitado otra persona: aquí no se tocó nada, ni el enlace. */
  yaQuitada: { por: QuienCambio | null; en: string | null } | null;
  /** Si se pidió cambiar el enlace: cómo quedó, con `choque` si ya no era el que se veía. */
  enlace: EnlaceDia | null;
}

type EnlacePorCambiar = { visto: EnlaceVisto; nuevo: EnlaceNuevo } | null;
const loDelEnlace = (e: EnlacePorCambiar) =>
  e
    ? {
        p_visto: e.visto.id,
        p_movimiento: e.visto.movimiento,
        p_hash: e.nuevo.hash,
        p_version: e.nuevo.version,
      }
    : {};

/**
 * «Quitar»: deja de entrar a la colegiada; lo que hizo queda. Con `enlace`, en el mismo guardado se cambia por
 * otro el enlace que se tenía a la vista (1415). Repetirlo contesta como la primera vez.
 */
export async function quitarPersona(
  cliente: ClienteSupabase,
  personalId: string,
  enlace: EnlacePorCambiar,
): Promise<{ ok: true; datos: Record<string, unknown> } | Fallo> {
  if (!UUID.test(personalId)) return { ok: false, error: "Revisa los datos." };
  const { data, error } = await cliente.schema("app").rpc("fn_quitar_persona_colegiada", {
    p_personal: personalId,
    ...loDelEnlace(enlace),
    ...(enlace ? { p_id: enlace.nuevo.id } : {}),
  });
  if (error || !data) return fallo(error);
  return { ok: true, datos: data as Record<string, unknown> };
}

/** Quita un nombramiento de moderador (el de fábrica no se quita); `enlace`, igual que arriba. */
export async function quitarNombramiento(
  cliente: ClienteSupabase,
  membresiaId: string,
  enlace: EnlacePorCambiar,
): Promise<{ ok: true; datos: Record<string, unknown> } | Fallo> {
  if (!UUID.test(membresiaId)) return { ok: false, error: "Revisa los datos." };
  const { data, error } = await cliente.schema("app").rpc("fn_quitar_moderador", {
    p_id: membresiaId,
    ...loDelEnlace(enlace),
    ...(enlace ? { p_enlace: enlace.nuevo.id } : {}),
  });
  if (error || !data)
    return codigoDeSqlstate(error?.code) === "sin_permiso"
      ? { ok: false, error: "Solo el moderador de la colegiada, para alguien de su colegiada." }
      : fallo(error);
  return { ok: true, datos: data as Record<string, unknown> };
}
