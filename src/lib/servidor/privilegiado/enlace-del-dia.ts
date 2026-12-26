import { createHmac, randomUUID } from "node:crypto";
import { comprobar, SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { esModerador } from "@/lib/datos/acceso";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { fallo } from "@/lib/datos/quirofano/mesa/comun";
import { enlaceDelDiaEnLaBase } from "@/lib/datos/quirofano/mesa/enlace-dia";
import { TOKEN_ENLACE } from "@/lib/dominio/quirofano/acta-colegiada";
import {
  programacionDelDia,
  RUTA_DIA_PUBLICO,
  type AccionEnlaceDia,
  type EnlaceDia,
  type ProgramacionDelDia,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import type { ResultadoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { clientePrivilegiado } from "./cliente";
import { hashDeToken } from "./enlace-colegiada";
import { comoBytea, esFaltaDePimienta, pimientas } from "./pimienta";

/**
 * Enlace público de la programación oficial del día (1334). Mismo trato que el de la colegiada
 * (enlace-colegiada.ts), con su propio prefijo: el token es HMAC-SHA256(pimienta del servidor,
 * «argus:enlace-del-dia:<id>»), la base guarda SOLO su sha256 y un token de uno nunca abre el otro.
 *
 * Sin ids libres:
 *  - Moderador (`enlaceDelDia`): PRIMERO la sesión (app.es_moderador con su segundo factor); la base lo
 *    vuelve a comprobar y toma la unidad de esa sesión. Aquí no se usa la clave de servicio.
 *  - Página pública (`leerProgramacionDelDia`): la «sesión» es el token. PRIMERO su forma y solo
 *    entonces, con la clave de servicio, app.programacion_del_dia, que busca por la huella, frena por
 *    origen a quien prueba enlaces y contesta lo mismo si no existe, se apagó o caducó.
 *  - Página abierta (`huellaDelDia`): igual, app.programacion_del_dia_huella; no trae datos.
 */

const PREFIJO = "argus:enlace-del-dia:";

export const tokenDelDia = (id: string, pimienta: Buffer): string =>
  createHmac("sha256", pimienta)
    .update(PREFIJO + id)
    .digest("base64url");

const urlDelDia = (origen: string, token: string) =>
  `${origen.replace(/\/+$/, "")}${RUTA_DIA_PUBLICO}/${token}`;

interface FilaEnlace {
  dias: string[];
  caducado: boolean;
  caduca_en: string;
  apagado: boolean;
  enlace: { id: string; version_clave: number } | null;
  choque?: boolean;
}

export async function enlaceDelDia(
  cliente: ClienteSupabase,
  d: { accion: AccionEnlaceDia; dia: string; visto: string | null },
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
    // Sin su clave el servidor no arma enlaces, pero apagar el que ya anda por ahí sí se puede.
    if (d.accion !== "apagar")
      return {
        ok: false,
        mensaje: "El servidor no tiene su clave para armar enlaces. Avisa a quien lo administra.",
        codigo: null,
      };
  }
  let nuevo;
  if (claves && d.accion !== "apagar") {
    const id = randomUUID();
    nuevo = {
      id,
      hash: comoBytea(hashDeToken(tokenDelDia(id, claves.vigente.bytes))),
      version: claves.vigente.version,
    };
  }
  const { data, error } = await enlaceDelDiaEnLaBase(cliente, d.accion, d.dia, d.visto, nuevo);
  if (error) return fallo(error);
  const f = data as unknown as FilaEnlace;
  const clave =
    f.enlace &&
    [claves?.vigente, claves?.anterior].find((x) => x?.version === f.enlace!.version_clave);
  return {
    ok: true,
    avisos: [],
    enlace: {
      dias: f.dias,
      caducado: f.caducado,
      caducaEn: f.caduca_en,
      apagado: f.apagado,
      id: f.enlace?.id ?? null,
      url: f.enlace && clave ? urlDelDia(origen, tokenDelDia(f.enlace.id, clave.bytes)) : null,
      sinCopia: Boolean(f.enlace && !clave),
      choque: f.choque === true,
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
