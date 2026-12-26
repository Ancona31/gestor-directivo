import { createHmac, randomUUID } from "node:crypto";
import { comprobar, SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { esModerador } from "@/lib/datos/acceso";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { fallo } from "@/lib/datos/quirofano/mesa/comun";
import { enlaceDelDiaEnLaBase } from "@/lib/datos/quirofano/mesa/enlace-dia";
import { leerQuienYCuando } from "@/lib/dominio/guardado";
import { TOKEN_ENLACE } from "@/lib/dominio/quirofano/acta-colegiada";
import {
  programacionDelDia,
  RUTA_DIA_PUBLICO,
  type AccionEnlaceDia,
  type EnlaceDia,
  type EnlaceVisto,
  type ProgramacionDelDia,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import type { ResultadoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { clientePrivilegiado } from "./cliente";
import { hashDeToken } from "./enlace-colegiada";
import { comoBytea, esFaltaDePimienta, pimientas } from "./pimienta";

/**
 * La dirección pública de la programación, siempre la misma (1394). Mismo trato que el enlace de la
 * colegiada (enlace-colegiada.ts), con su propio prefijo: el token es HMAC-SHA256(pimienta del servidor,
 * «argus:enlace-del-dia:<id>»), la base guarda SOLO su sha256 y un token de uno nunca abre el otro. Como
 * sale del id, el mismo enlace se puede volver a copiar cuando sea, también después de apagarlo y encenderlo.
 *
 * Sin ids libres:
 *  - Moderador (`enlaceDelDia`): PRIMERO la sesión (app.es_moderador con su segundo factor); la base lo
 *    vuelve a comprobar y toma la unidad de esa sesión. Aquí no se usa la clave de servicio.
 *  - Página pública (`leerProgramacionDelDia`): la «sesión» es el token. PRIMERO su forma y solo
 *    entonces, con la clave de servicio, app.programacion_del_dia, que busca por la huella, frena por
 *    origen a quien prueba enlaces y contesta lo mismo si no existe, se apagó o se cambió.
 *  - Página abierta (`huellaDelDia`): igual, app.programacion_del_dia_huella; no trae datos.
 *  - El logo (`logoDelDia`): igual, app.programacion_del_dia_logo; la clave descarga solo la ruta que dio la base.
 */

const PREFIJO = "argus:enlace-del-dia:";

export const tokenDelDia = (id: string, pimienta: Buffer): string =>
  createHmac("sha256", pimienta)
    .update(PREFIJO + id)
    .digest("base64url");

const urlDelDia = (origen: string, token: string) =>
  `${origen.replace(/\/+$/, "")}${RUTA_DIA_PUBLICO}/${token}`;

interface FilaEnlace {
  enlace: { id: string; version_clave: number; apagado: boolean; movimiento: number } | null;
  choque?: unknown;
}

export async function enlaceDelDia(
  cliente: ClienteSupabase,
  d: { accion: AccionEnlaceDia; visto: EnlaceVisto | null },
  origen: string,
): Promise<ResultadoMesa<{ enlace: EnlaceDia }>> {
  const modera = await comprobar(esModerador(cliente));
  if (modera === SIN_COMPROBAR) return { ok: false, mensaje: TEXTO_SIN_COMPROBAR, codigo: null };
  if (!modera)
    return { ok: false, mensaje: "Solo un moderador puede hacerlo.", codigo: "sin_permiso" };
  let claves;
  try {
    claves = pimientas();
  } catch (e) {
    if (!esFaltaDePimienta(e)) throw e;
    // Sin su clave el servidor no arma direcciones, pero apagar la que ya anda por ahí sí se puede.
    if (d.accion !== "apagar")
      return {
        ok: false,
        mensaje: "El servidor no tiene su clave para armar enlaces. Avisa a quien lo administra.",
        codigo: null,
      };
  }
  let nuevo;
  if (claves && (d.accion === "compartir" || d.accion === "cambiar")) {
    const id = randomUUID();
    nuevo = {
      id,
      hash: comoBytea(hashDeToken(tokenDelDia(id, claves.vigente.bytes))),
      version: claves.vigente.version,
    };
  }
  const { data, error } = await enlaceDelDiaEnLaBase(cliente, d.accion, d.visto, nuevo);
  if (error) return fallo(error);
  const { enlace, choque } = data as unknown as FilaEnlace;
  const clave =
    enlace && [claves?.vigente, claves?.anterior].find((x) => x?.version === enlace.version_clave);
  const abierto = enlace && !enlace.apagado;
  return {
    ok: true,
    avisos: [],
    enlace: {
      visto: enlace ? { id: enlace.id, movimiento: enlace.movimiento } : null,
      apagado: enlace?.apagado === true,
      url: abierto && clave ? urlDelDia(origen, tokenDelDia(enlace.id, clave.bytes)) : null,
      sinCopia: Boolean(abierto && !clave),
      choque: choque ? leerQuienYCuando(choque) : null,
    },
  };
}

/** Lo que ve quien abre el enlace. Un token con otra forma no llega a la base. `ip`: para el freno. */
export async function leerProgramacionDelDia(
  token: string,
  ip: string | null,
): Promise<ProgramacionDelDia> {
  if (!TOKEN_ENLACE.test(token)) return { estado: "no_disponible" };
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("programacion_del_dia", { p_hash: comoBytea(hashDeToken(token)), p_ip: ip ?? "" });
  if (error) throw new Error("No se pudo leer la programación.");
  return programacionDelDia(data);
}

/** ¿Sigue abriendo, y con qué huella? Null: ya no. La página abierta la pregunta cada pocos segundos. */
export async function huellaDelDia(token: string, ip: string | null): Promise<string | null> {
  if (!TOKEN_ENLACE.test(token)) return null;
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("programacion_del_dia_huella", { p_hash: comoBytea(hashDeToken(token)), p_ip: ip ?? "" });
  if (error) throw new Error("No se pudo comprobar el enlace.");
  return typeof data === "string" ? data : null;
}

const RUTA_LOGO = /^[0-9a-f-]{36}\/logo-principal-[0-9a-f-]{36}\.png$/;

/** El logo del hospital, solo mientras el enlace abre. Sin logo, o si no se pudo leer, null: la página va sin él. */
export async function logoDelDia(token: string, ip: string | null): Promise<ArrayBuffer | null> {
  if (!TOKEN_ENLACE.test(token)) return null;
  const clave = clientePrivilegiado();
  const { data: ruta, error } = await clave
    .schema("app")
    .rpc("programacion_del_dia_logo", { p_hash: comoBytea(hashDeToken(token)), p_ip: ip ?? "" });
  if (error || typeof ruta !== "string" || !RUTA_LOGO.test(ruta)) return null;
  const { data: archivo } = await clave.storage.from("identidad").download(ruta);
  return archivo ? archivo.arrayBuffer() : null;
}
