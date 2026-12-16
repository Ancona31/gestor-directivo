"use server";

import { randomUUID } from "node:crypto";
import { formatearCodigo } from "@/lib/acceso/codigos";
import { CODIGO_SIN_CLAVE } from "@/lib/acceso/configuracion-acceso";
import { clienteServidor } from "@/lib/datos/servidor";
import { leerDirectorio } from "@/lib/datos/quirofano/colegiada-directorio";
import {
  correoLimpio,
  personaDeLaBase,
  telegramLimpio,
  type Directorio,
  type Envio,
  type PersonaColegiada,
} from "@/lib/dominio/quirofano/colegiada-personas";
import { codigosParaModerador } from "@/lib/servidor/privilegiado/codigos-colegiada";
import { SIN_CLAVE } from "@/lib/servidor/privilegiado/pimienta";
import { ponerVersion } from "@/lib/servidor/privilegiado/version-codigos";

/**
 * Acciones del panel de personas de la colegiada (E4C, 0991). Corren con la sesión de quien llama:
 * la base comprueba al moderador y su unidad; nada de eso viaja desde el navegador. Consumen
 * Acceso sin tocarlo: el alta usa los códigos de `codigosParaModerador` y la base llama a
 * `app.fn_alta_colegiada_en_bloque`, `fn_cambiar_datos_colegiada` y `fn_baja_colegiada`.
 */

type Fallo = { ok: false; error: string };
const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const SIN_MODERADOR = "Solo el moderador de la colegiada. Si tu sesión terminó, vuelve a entrar.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INTENTOS_23505 = 3;

function fallo(error: { code?: string; message?: string } | null): Fallo {
  const m = error?.message?.trim() ?? "";
  switch (error?.code) {
    case "42501":
      return { ok: false, error: SIN_MODERADOR };
    case "40001":
      return {
        ok: false,
        error: "Alguien cambió a esta persona mientras la veías. Vuelve a cargar.",
      };
    case "P0002":
      return { ok: false, error: "Esa persona ya no está en la colegiada." };
    case "22023":
    case "P0001":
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

export async function leerDirectorioAccion(): Promise<Directorio | null> {
  return leerDirectorio(await clienteServidor());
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

/**
 * «Agregar persona» y «Agregar varias»: cada una con su código de alta (4 números, 7 días) para la
 * hoja que se entrega en mano. Todo o nada.
 */
export async function agregarPersonasAccion(
  personas: PersonaNueva[],
): Promise<{ ok: true; hoja: HojaDeCodigos[] } | Fallo> {
  if (!Array.isArray(personas) || personas.length < 1 || personas.length > 200)
    return { ok: false, error: "Agrega de 1 a 200 personas." };
  const limpias = personas.map((p) => ({
    nombre: String(p.nombre ?? "")
      .replace(/\s+/g, " ")
      .trim(),
    cargo: p.cargo ? String(p.cargo).replace(/\s+/g, " ").trim().slice(0, 120) : null,
    servicio: String(p.servicioHospitalId ?? ""),
    papel: p.papel === "medico" || p.papel === "asistente" ? p.papel : undefined,
    correo: p.correo ? correoLimpio(String(p.correo)) : null,
    correoMal: Boolean(p.correo && !correoLimpio(String(p.correo))),
    telegram: p.telegram ? telegramLimpio(String(p.telegram)) : null,
    telegramMal: Boolean(p.telegram && !telegramLimpio(String(p.telegram))),
  }));
  for (const [i, p] of limpias.entries()) {
    const quien = limpias.length > 1 ? `Renglón ${i + 1}: ` : "";
    if (p.nombre.length < 3 || p.nombre.length > 200)
      return { ok: false, error: `${quien}el nombre lleva de 3 a 200 letras.` };
    if (!UUID.test(p.servicio)) return { ok: false, error: `${quien}elige su servicio.` };
    if (p.correoMal) return { ok: false, error: `${quien}el correo no es válido.` };
    if (p.telegramMal)
      return {
        ok: false,
        error: `${quien}el usuario de Telegram lleva de 5 a 32 letras, números o _.`,
      };
  }
  const cliente = await clienteServidor();
  const referencias = limpias.map(() => randomUUID());
  for (let intento = 0; intento < INTENTOS_23505; intento++) {
    const codigos = await codigosParaModerador(cliente, "alta", limpias.length);
    if (codigos === SIN_CLAVE) return { ok: false, error: CODIGO_SIN_CLAVE };
    if (!codigos) return { ok: false, error: SIN_MODERADOR };
    const { data, error } = await cliente.schema("app").rpc("fn_agregar_personas_colegiada", {
      p_personas: limpias.map((p, i) => ({
        referencia: referencias[i],
        nombre: p.nombre,
        cargo: p.cargo,
        servicio_hospital_id: p.servicio,
        ...(p.papel ? { papel: p.papel } : {}),
        correo: p.correo,
        telegram: p.telegram,
        huella: codigos[i].huellaHex,
      })),
    });
    if (error?.code === "23505") continue;
    if (error || !Array.isArray(data)) return fallo(error);
    await ponerVersion(cliente, codigos);
    const porRef = new Map<string, number>(referencias.map((r, i) => [r, i]));
    return {
      ok: true,
      hoja: (
        data as {
          referencia: string;
          personal_id: string;
          vence_en: string | null;
          ya_existia: boolean;
        }[]
      )
        .filter((f) => !f.ya_existia && f.vence_en)
        .map((f) => {
          const i = porRef.get(f.referencia) ?? 0;
          return {
            personaId: f.personal_id,
            nombre: limpias[i].nombre,
            codigo: formatearCodigo(codigos[i].codigo),
            venceEn: f.vence_en as string,
          };
        }),
    };
  }
  return { ok: false, error: NO_SE_PUDO };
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
export async function guardarPersonaAccion(
  personalId: string,
  cambios: CambiosPersona,
  version: number | null,
): Promise<{ ok: true; persona: PersonaColegiada } | Fallo> {
  if (!UUID.test(personalId)) return { ok: false, error: "Revisa los datos." };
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
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_persona_colegiada", {
    p_personal: personalId,
    p_datos: d,
    p_version: version ?? undefined,
  });
  if (error || !data) return fallo(error);
  return { ok: true, persona: personaDeLaBase(data) };
}

/** «Quitar»: deja de entrar a la colegiada y de recibir el enlace. Lo que hizo queda. */
export async function quitarPersonaAccion(personalId: string): Promise<{ ok: true } | Fallo> {
  if (!UUID.test(personalId)) return { ok: false, error: "Revisa los datos." };
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_quitar_persona_colegiada", { p_personal: personalId });
  if (error) return fallo(error);
  return { ok: true };
}
