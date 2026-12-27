import { createHmac, randomUUID } from "node:crypto";
import {
  comprobar,
  NO_SE_PUDO_COMPROBAR,
  SIN_COMPROBAR,
  TEXTO_SIN_COMPROBAR,
} from "@/lib/acceso/sin-comprobar";
import { esModerador } from "@/lib/datos/acceso";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { fallo } from "@/lib/datos/quirofano/mesa/comun";
import {
  quitarNombramiento,
  quitarPersona,
  SIN_MODERADOR,
  type Fallo,
  type PersonaQuitada,
} from "@/lib/datos/quirofano/colegiada-personas-operaciones";
import { enlaceDelDiaEnLaBase, type EnlaceNuevo } from "@/lib/datos/quirofano/mesa/enlace-dia";
import { leerQuienYCuando } from "@/lib/dominio/guardado";
import { TOKEN_ENLACE } from "@/lib/dominio/quirofano/acta-colegiada";
import {
  programacionDelDia,
  RUTA_DIA_PUBLICO,
  type AccionEnlaceDia,
  type EnlaceDia,
  type EnlaceVisto,
  type ProgramacionDelDia,
  type QueEnlace,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import type { ResultadoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { clientePrivilegiado } from "./cliente";
import { hashDeToken, tokenDeEnlace, urlDeEnlace } from "./enlace-colegiada";
import { comoBytea, esFaltaDePimienta, pimientas } from "./pimienta";

/**
 * Las direcciones públicas fijas: la de la programación (1394) y, para su moderador, también la semanal de la
 * colegiada (1415; lo que ve quien la abre está en enlace-colegiada.ts). Cada una con su prefijo: el token es HMAC-SHA256(pimienta del servidor,
 * «argus:enlace-del-dia:<id>»), la base guarda SOLO su sha256 y un token de uno nunca abre el otro. Como
 * sale del id, el mismo enlace se puede volver a copiar cuando sea, también después de apagarlo y encenderlo.
 *
 * Sin ids libres:
 *  - Moderador (`enlaceDelDia`, `quitarDeLaColegiada`, `quitarDeModerador`): PRIMERO la sesión (app.es_moderador con su segundo factor); la base lo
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

/** Cada una con su ruta y con el prefijo de su token. */
const URL_DE: Record<QueEnlace, (origen: string, id: string, pimienta: Buffer) => string> = {
  programacion: (origen, id, pimienta) => urlDelDia(origen, tokenDelDia(id, pimienta)),
  colegiada: (origen, id, pimienta) => urlDeEnlace(origen, tokenDeEnlace(id, pimienta)),
};
const TOKEN_DE: Record<QueEnlace, (id: string, pimienta: Buffer) => string> = {
  programacion: tokenDelDia,
  colegiada: tokenDeEnlace,
};

const SIN_CLAVE = "El servidor no tiene su clave para armar enlaces. Avisa a quien lo administra.";
type Claves = ReturnType<typeof pimientas>;
/** Null: a este servidor le falta su clave. */
function lasClaves(): Claves | null {
  try {
    return pimientas();
  } catch (e) {
    if (esFaltaDePimienta(e)) return null;
    throw e;
  }
}

function enlaceNuevo(que: QueEnlace, { vigente }: Claves): EnlaceNuevo {
  const id = randomUUID();
  return {
    id,
    hash: comoBytea(hashDeToken(TOKEN_DE[que](id, vigente.bytes))),
    version: vigente.version,
  };
}

interface FilaEnlace {
  enlace: { id: string; version_clave: number; apagado: boolean; movimiento: number } | null;
  choque?: unknown;
  envio_automatico?: boolean;
  de_semana?: boolean;
}

function armar(que: QueEnlace, datos: unknown, claves: Claves | null, origen: string): EnlaceDia {
  const { enlace, choque, envio_automatico, de_semana } = datos as FilaEnlace;
  const clave =
    enlace && [claves?.vigente, claves?.anterior].find((x) => x?.version === enlace.version_clave);
  const abierto = enlace && !enlace.apagado;
  return {
    visto: enlace ? { id: enlace.id, movimiento: enlace.movimiento } : null,
    apagado: enlace?.apagado === true,
    url: abierto && clave ? URL_DE[que](origen, enlace.id, clave.bytes) : null,
    sinCopia: Boolean(abierto && !clave),
    choque: choque ? leerQuienYCuando(choque) : null,
    ...(envio_automatico === undefined ? {} : { envioAutomatico: envio_automatico }),
    ...(de_semana ? { deSemana: true } : {}),
  };
}

export async function enlaceDelDia(
  cliente: ClienteSupabase,
  d: { que: QueEnlace; accion: AccionEnlaceDia | "al_cerrar"; visto: EnlaceVisto | null },
  origen: string,
): Promise<ResultadoMesa<{ enlace: EnlaceDia }>> {
  const modera = await comprobar(esModerador(cliente));
  if (modera === SIN_COMPROBAR) return { ok: false, mensaje: TEXTO_SIN_COMPROBAR, codigo: null };
  if (!modera)
    return { ok: false, mensaje: "Solo un moderador puede hacerlo.", codigo: "sin_permiso" };
  const claves = lasClaves();
  // Sin su clave el servidor no arma direcciones, pero apagar la que ya anda por ahí sí se puede.
  if (!claves && d.accion !== "apagar" && d.accion !== "leer")
    return { ok: false, mensaje: SIN_CLAVE, codigo: null };
  const nace = d.accion === "compartir" || d.accion === "cambiar" || d.accion === "al_cerrar";
  const { data, error } = await enlaceDelDiaEnLaBase(
    cliente,
    d.que,
    d.accion,
    d.visto,
    claves && nace ? enlaceNuevo(d.que, claves) : undefined,
  );
  if (error) return fallo(error);
  return { ok: true, avisos: [], enlace: armar(d.que, data, claves, origen) };
}

/**
 * Quitar a una persona del directorio de la colegiada (1415) y, si se tenía a la vista el enlace y se pidió, cambiarlo
 * por otro en el mismo guardado. PRIMERO la sesión del moderador; aquí no se usa la clave de servicio.
 */
export async function quitarDeLaColegiada(
  cliente: ClienteSupabase,
  personalId: string,
  visto: EnlaceVisto | null,
): Promise<PersonaQuitada | Fallo> {
  const r = await quitarConEnlace(cliente, visto, (e) => quitarPersona(cliente, personalId, e));
  if (!r.ok) return r;
  const { ya_quitada } = r.datos;
  return {
    ok: true,
    yaQuitada: ya_quitada ? leerQuienYCuando(ya_quitada) : null,
    enlace: r.enlace,
  };
}

/** Quitar a un moderador; con el enlace, igual. */
export async function quitarDeModerador(
  cliente: ClienteSupabase,
  membresiaId: string,
  visto: EnlaceVisto | null,
): Promise<{ ok: true; enlace: EnlaceDia | null } | Fallo> {
  const r = await quitarConEnlace(cliente, visto, (e) =>
    quitarNombramiento(cliente, membresiaId, e),
  );
  return r.ok ? { ok: true, enlace: r.enlace } : r;
}

async function quitarConEnlace(
  cliente: ClienteSupabase,
  visto: EnlaceVisto | null,
  quitar: (
    e: { visto: EnlaceVisto; nuevo: EnlaceNuevo } | null,
  ) => Promise<{ ok: true; datos: Record<string, unknown> } | Fallo>,
): Promise<{ ok: true; datos: Record<string, unknown>; enlace: EnlaceDia | null } | Fallo> {
  const modera = await comprobar(esModerador(cliente));
  if (modera === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!modera) return { ok: false, error: SIN_MODERADOR };
  const claves = visto && lasClaves();
  if (visto && !claves) return { ok: false, error: SIN_CLAVE };
  const r = await quitar(
    visto && claves ? { visto, nuevo: enlaceNuevo("colegiada", claves) } : null,
  );
  if (!r.ok) return r;
  // La dirección nueva no viaja: quien se quita a sí mismo no debe recibirla, y se reparte desde Configuración.
  const enlace = "enlace" in r.datos ? armar("colegiada", r.datos, claves, "") : null;
  return { ...r, enlace: enlace && { ...enlace, url: null } };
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
