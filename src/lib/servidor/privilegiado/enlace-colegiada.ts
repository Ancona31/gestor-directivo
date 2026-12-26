import { createHash, createHmac, randomUUID } from "node:crypto";
import { comprobar, NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { esModerador } from "@/lib/datos/acceso";
import {
  cambiarEnlaceEnLaBase,
  enlaceEnLaBase,
  type VistoYClave,
} from "@/lib/datos/quirofano/colegiada-enlace";
import { choqueDeError, type Choque } from "@/lib/dominio/guardado";
import type { EnlaceVisto } from "@/lib/dominio/quirofano/choque-acta";
import {
  programacionPublicaDeLaBase,
  RUTA_PROGRAMACION_PUBLICA,
  TOKEN_ENLACE,
  type EstadoEnlace,
  type ProgramacionPublica,
} from "@/lib/dominio/quirofano/acta-colegiada";
import { clientePrivilegiado } from "./cliente";
import { comoBytea, esFaltaDePimienta, pimientas } from "./pimienta";

/**
 * Enlace público de la programación de la colegiada (E4C, 0993; especificación §6.7). Sin cuenta
 * ni clave para quien lo abre; la base guarda SOLO el sha256 del token.
 *
 * El token se deriva aquí: HMAC-SHA256(pimienta del servidor, «argus:enlace-colegiada:<id>») en
 * base64url (43 caracteres). Así el moderador puede volver a copiar el enlace cuando quiera sin
 * que la base lo sepa nunca; `version_clave` dice con qué pimienta se derivó (la vigente o la
 * anterior a una rotación). Una copia de la base no basta para armar un enlace: falta la pimienta.
 *
 * Sin ids libres:
 *  - Moderador (`enlaceDelModerador`): PRIMERO la sesión (app.es_moderador con su segundo factor) y
 *    la base vuelve a comprobar al moderador y que el ciclo es de SU unidad; el id del enlace nuevo
 *    lo genera este servidor. Aquí no se usa la clave de servicio.
 *  - Página pública (`leerProgramacionPublica`): la «sesión» es el token. PRIMERO se valida su
 *    forma (43 caracteres base64url) y solo entonces, con la clave de servicio, se pregunta a
 *    app.programacion_publica (solo service_role), que busca por el hash, aplica el freno por
 *    origen y devuelve SOLO lo publicado (nada antes del cierre). Nada más usa la clave.
 */

const PREFIJO = "argus:enlace-colegiada:";

/** El token de un enlace (puro: lo usan las pruebas). */
export function tokenDeEnlace(id: string, pimienta: Buffer): string {
  return createHmac("sha256", pimienta)
    .update(PREFIJO + id)
    .digest("base64url");
}

export function hashDeToken(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}

export function urlDeEnlace(origen: string, token: string): string {
  return `${origen.replace(/\/+$/, "")}${RUTA_PROGRAMACION_PUBLICA}/${token}`;
}

export type { EstadoEnlace };

/** «al_cerrar» (1007): lo que hace el cierre de la colegiada; respeta el enlace apagado. */
export type AccionEnlace = "leer" | "crear" | "cambiar" | "apagar" | "al_cerrar";

export type ResultadoEnlace =
  | { ok: true; enlace: EstadoEnlace }
  | {
      ok: false;
      codigo: "sin_permiso" | "no_existe" | "regla" | "sin_clave" | "falla" | "otro";
      error: string;
      /** Ya es otro enlace, o ya lo apagaron (1467). */
      choque?: Choque | null;
    };

interface FilaEnlace {
  ciclo_id: string;
  cerrada: boolean;
  caducado: boolean;
  caduca_en: string;
  envio_automatico: boolean;
  destinatarios: number;
  apagado?: boolean;
  enlace: { id: string; version_clave: number } | null;
}

function armar(fila: FilaEnlace, origen: string): EstadoEnlace {
  let url: string | null = null;
  let sinCopia = false;
  if (fila.enlace) {
    try {
      const { vigente, anterior } = pimientas();
      const p = [vigente, anterior].find((x) => x?.version === fila.enlace!.version_clave);
      if (p) url = urlDeEnlace(origen, tokenDeEnlace(fila.enlace.id, p.bytes));
      else sinCopia = true;
    } catch (e) {
      if (!esFaltaDePimienta(e)) throw e;
      sinCopia = true;
    }
  }
  return {
    cicloId: fila.ciclo_id,
    cerrada: fila.cerrada,
    caducado: fila.caducado,
    caducaEn: fila.caduca_en,
    enlaceId: fila.enlace?.id ?? null,
    envioAutomatico: fila.envio_automatico,
    destinatarios: fila.destinatarios,
    apagado: fila.apagado === true && !fila.enlace,
    url,
    sinCopia,
  };
}

/** Leer, crear, cambiar o apagar el enlace de una colegiada (solo el moderador). */
export async function enlaceDelModerador(
  cliente: ClienteSupabase,
  cicloId: string,
  accion: AccionEnlace,
  origen: string,
  /** Al cambiar o apagar: el enlace que se tenía a la vista y la clave contra repetidos. */
  x: VistoYClave<EnlaceVisto> = {},
): Promise<ResultadoEnlace> {
  const modera = await comprobar(esModerador(cliente));
  if (modera === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!modera)
    return { ok: false, codigo: "sin_permiso", error: "Solo el moderador de la colegiada." };
  let respuesta;
  if (accion === "leer") {
    respuesta = await enlaceEnLaBase(cliente, cicloId);
  } else if (accion === "apagar") {
    respuesta = await cambiarEnlaceEnLaBase(cliente, "apagar", cicloId, undefined, x);
  } else {
    let vigente;
    try {
      vigente = pimientas().vigente;
    } catch (e) {
      if (esFaltaDePimienta(e))
        return {
          ok: false,
          codigo: "sin_clave",
          error: "El servidor no tiene su clave para armar enlaces. Avisa a quien lo administra.",
        };
      throw e;
    }
    const id = randomUUID();
    respuesta = await cambiarEnlaceEnLaBase(
      cliente,
      accion,
      cicloId,
      {
        id,
        hash: comoBytea(hashDeToken(tokenDeEnlace(id, vigente.bytes))),
        version: vigente.version,
      },
      x,
    );
  }
  const { data, error } = respuesta;
  if (error) {
    if (error.code === "42501")
      return { ok: false, codigo: "sin_permiso", error: "Solo el moderador de la colegiada." };
    if (error.code === "P0002")
      return { ok: false, codigo: "no_existe", error: "Esa colegiada ya no existe." };
    if (error.code === "P0001") return { ok: false, codigo: "regla", error: `${error.message}.` };
    return {
      ok: false,
      codigo: "falla",
      error: "No se pudo. Vuelve a intentarlo.",
      choque: choqueDeError(error),
    };
  }
  return { ok: true, enlace: armar(data as unknown as FilaEnlace, origen) };
}

/**
 * Lo que ve quien abre el enlace. Un token con otra forma no llega a la base (no hay a quién
 * preguntar). `ip`: la del cliente según la plataforma (para el freno), o null.
 */
export async function leerProgramacionPublica(
  token: string,
  ip: string | null,
): Promise<ProgramacionPublica> {
  if (!TOKEN_ENLACE.test(token)) return { estado: "no_disponible" };
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("programacion_publica", {
      p_hash: comoBytea(hashDeToken(token)),
      p_ip: ip ?? "",
    });
  if (error) throw new Error("No se pudo leer la programación.");
  return programacionPublicaDeLaBase(data);
}
