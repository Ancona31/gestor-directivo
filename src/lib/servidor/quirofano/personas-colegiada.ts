"use server";

import { randomUUID } from "node:crypto";
import { formatearCodigo } from "@/lib/acceso/codigos";
import { CODIGO_SIN_CLAVE } from "@/lib/acceso/configuracion-acceso";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { leerDirectorio } from "@/lib/datos/quirofano/colegiada-directorio";
import type { VistoYClave } from "@/lib/datos/quirofano/colegiada-enlace";
import type { PersonaVista } from "@/lib/dominio/quirofano/choque-persona";
import * as casos from "@/lib/datos/quirofano/colegiada-personas-operaciones";
import {
  fallo,
  NO_SE_PUDO,
  SIN_MODERADOR,
  type CambiosPersona,
  type Fallo,
  type HojaDeCodigos,
  type PersonaNueva,
  type PersonaQuitada,
} from "@/lib/datos/quirofano/colegiada-personas-operaciones";
import {
  correoLimpio,
  telegramLimpio,
  type Directorio,
  type PersonaColegiada,
} from "@/lib/dominio/quirofano/colegiada-personas";
import type { EnlaceVisto } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { quitarDeLaColegiada } from "@/lib/servidor/privilegiado/enlace-del-dia";
import { comprobarCodigosParaModerador } from "@/lib/servidor/privilegiado/codigos-colegiada";
import { SIN_CLAVE } from "@/lib/servidor/privilegiado/pimienta";
import { ponerVersion } from "@/lib/servidor/privilegiado/version-codigos";

/**
 * Acciones del panel de personas de la colegiada (E4C, 0991). Corren con la sesión de quien llama:
 * la base comprueba al moderador y su unidad; nada de eso viaja desde el navegador. Consumen
 * Acceso sin tocarlo: el alta usa los códigos de `comprobarCodigosParaModerador` y la base llama a
 * `app.fn_alta_colegiada_en_bloque`, `fn_cambiar_datos_colegiada` y `fn_baja_colegiada`.
 *
 * Guardar y quitar viven en `src/lib/datos/quirofano/colegiada-personas-operaciones.ts` (aquí solo
 * se les pasa el cliente de la sesión), junto con los tipos y la traducción de errores. El alta en
 * bloque intercala la clave de servicio (códigos) con la base y se queda aquí entera.
 */

export type {
  CambiosPersona,
  HojaDeCodigos,
  PersonaNueva,
} from "@/lib/datos/quirofano/colegiada-personas-operaciones";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INTENTOS_23505 = 3;

export async function leerDirectorioAccion(): Promise<Directorio | null> {
  return leerDirectorio(await clienteServidor());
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
    const codigos = await comprobarCodigosParaModerador(cliente, "alta", limpias.length);
    if (codigos === SIN_CLAVE) return { ok: false, error: CODIGO_SIN_CLAVE };
    if (codigos === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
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

/** Guarda lo que cambió de una persona (cada campo al soltarlo). Devuelve la persona como quedó. */
export async function guardarPersonaAccion(
  personalId: string,
  cambios: CambiosPersona,
  version: number | null,
  x: VistoYClave<Partial<PersonaVista>> = {},
): Promise<{ ok: true; persona: PersonaColegiada } | Fallo> {
  return casos.guardarPersona(await clienteServidor(), personalId, cambios, version, x);
}

/** «Quitar»: deja de entrar a la colegiada. Con `enlace` (el que se tenía a la vista), también lo cambia por otro. */
export async function quitarPersonaAccion(
  personalId: string,
  enlace: EnlaceVisto | null = null,
): Promise<PersonaQuitada | Fallo> {
  if (enlace && !(UUID.test(enlace.id) && Number.isInteger(enlace.movimiento)))
    return { ok: false, error: "Revisa los datos." };
  return quitarDeLaColegiada(await clienteServidor(), personalId, enlace);
}
