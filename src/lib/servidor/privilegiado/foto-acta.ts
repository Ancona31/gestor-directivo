import { createHmac, timingSafeEqual } from "node:crypto";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate, type ErrorDeBase } from "@/lib/datos/errores";
import {
  descartarFotoActaEnLaBase,
  fotoActaEnLaBase,
  ponerFotoActaEnLaBase,
  reservarFotoActaEnLaBase,
  type VistoYClave,
} from "@/lib/datos/quirofano/colegiada-enlace";
import { choqueDeError, type Choque, type Visto } from "@/lib/dominio/guardado";
import type { FotoVista } from "@/lib/dominio/quirofano/choque-acta";
import { confirmarArchivoSubido } from "./archivos";
import { claveSecreta, clientePrivilegiado } from "./cliente";

/**
 * Foto del acta firmada de la colegiada (E4C, 0992; opcional: «se puede subir una foto del acta
 * firmada»). El almacén es el privado de los archivos (bucket «evidencia», reglas de 0018, sin
 * tocar sus archivos); el moderador no tiene servicio de Piso en su sesión, así que la firma de la
 * subida y la lectura van por aquí. El archivo NO pasa por el servidor (una acción de servidor solo
 * admite 1 MB): el navegador lo sube directo a Storage, como los archivos de la consulta externa.
 * Sin ids libres:
 *   1. la SESIÓN reserva (app.fn_reservar_foto_acta: moderador y acta de SU unidad; la base fija
 *      la ruta <anfitrión>/otro/<año>/<mes>/<id>.<ext> y el tipo y tamaño permitidos);
 *   2. solo entonces la clave firma la subida a ESA ruta (la que devolvió la base, nunca una del
 *      cliente) y el navegador sube a esa URL;
 *   3. al confirmar, primero la sesión (quién es); la clave solo confirma (SHA-256 calculado aquí)
 *      el archivo de la FICHA que se dio al reservar: el id del archivo atado, con HMAC de la clave
 *      secreta y por 30 minutos, a ESA persona y ESA acta (la clave de servicio no lee de quién es
 *      una reserva: 0102 solo le da id, bucket y ruta). Un id suelto no sirve. Después la misma
 *      sesión la pone en el acta (app.fn_poner_foto_acta comprueba moderador, unidad y archivo).
 * La que se elige y no se pone se da de baja con su ficha.
 * Ver: la sesión pregunta dónde está (app.foto_acta: quien ve la colegiada, anota la lectura) y
 * la clave firma una dirección de 60 segundos.
 */

export class ErrorFotoActa extends Error {
  constructor(
    readonly estado: 400 | 403 | 404 | 500,
    mensaje: string,
    /** El acta ya tiene otra foto, o ya se la quitaron (1442). */
    readonly choque: Choque | null = null,
  ) {
    super(mensaje);
    this.name = "ErrorFotoActa";
  }
}

function deLaBase(e: ErrorDeBase): ErrorFotoActa {
  switch (codigoDeSqlstate(e.code)) {
    case "sin_permiso":
      return new ErrorFotoActa(403, "Solo el moderador de la colegiada.");
    case "no_encontrado":
      return new ErrorFotoActa(404, "Esa acta ya no está.");
    case "dato_invalido":
      return new ErrorFotoActa(400, "La foto va en JPG, PNG, WEBP o PDF, de hasta 20 MB.");
    default:
      return new ErrorFotoActa(
        500,
        "No se pudo subir la foto. Vuelve a intentarlo.",
        choqueDeError(e),
      );
  }
}

const VIGENCIA_FICHA_MS = 30 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function usuarioDeLaSesion(cliente: ClienteSupabase): Promise<string> {
  const { data } = await cliente.auth.getClaims().catch(() => ({ data: null }));
  const usuario = data?.claims?.sub;
  if (!usuario) throw new ErrorFotoActa(403, "Solo el moderador de la colegiada.");
  return usuario;
}

function firma(usuario: string, actaId: string, archivoId: string, vence: number): Buffer {
  return createHmac("sha256", claveSecreta())
    .update(`argus:foto-acta:${usuario}:${actaId}:${archivoId}:${vence}`)
    .digest();
}

/** «<archivo>.<vence>.<firma>»: el archivo reservado, atado a la persona y al acta. */
export function fichaFotoActa(
  usuario: string,
  actaId: string,
  archivoId: string,
  ahora = Date.now(),
): string {
  const vence = ahora + VIGENCIA_FICHA_MS;
  return `${archivoId}.${vence}.${firma(usuario, actaId, archivoId, vence).toString("base64url")}`;
}

/** El archivo de la ficha si es de esa persona y esa acta y no ha vencido; si no, null. */
export function archivoDeLaFicha(
  ficha: string,
  usuario: string,
  actaId: string,
  ahora = Date.now(),
): string | null {
  const [archivoId, venceTexto, firmaTexto, ...resto] = ficha.split(".");
  const vence = Number(venceTexto);
  if (resto.length || !UUID.test(archivoId ?? "") || !Number.isSafeInteger(vence) || !firmaTexto)
    return null;
  if (vence < ahora) return null;
  const esperada = firma(usuario, actaId, archivoId, vence);
  const dada = Buffer.from(firmaTexto, "base64url");
  if (dada.length !== esperada.length || !timingSafeEqual(dada, esperada)) return null;
  return archivoId;
}

/**
 * Reserva la foto del acta (sesión) y firma su subida directa a Storage (clave, a la ruta que dio
 * la base). Devuelve la URL de subida y la ficha para confirmarla.
 */
export async function reservarSubidaFotoActa(
  cliente: ClienteSupabase,
  actaId: string,
  mime: string,
  bytes: number,
  visto?: Visto<FotoVista>,
): Promise<{ ficha: string; urlFirmada: string }> {
  const usuario = await usuarioDeLaSesion(cliente);
  const { data: reserva, error } = await reservarFotoActaEnLaBase(
    cliente,
    actaId,
    mime,
    bytes,
    visto,
  );
  if (error || !reserva) throw deLaBase(error ?? {});
  const r = reserva as { archivo_id: string; bucket: string; ruta: string };
  const { data: firmada, error: errorFirma } = await clientePrivilegiado()
    .storage.from(r.bucket)
    .createSignedUploadUrl(r.ruta);
  if (errorFirma || !firmada)
    throw new ErrorFotoActa(500, "No se pudo subir la foto. Vuelve a intentarlo.");
  return { ficha: fichaFotoActa(usuario, actaId, r.archivo_id), urlFirmada: firmada.signedUrl };
}

/** Tras la subida directa: confirma el archivo de la ficha (SHA-256 aquí) y lo pone en el acta. */
export async function ponerFotoActaSubida(
  cliente: ClienteSupabase,
  actaId: string,
  ficha: string,
  x: VistoYClave<FotoVista> = {},
): Promise<{ subidaEn: string; por: string }> {
  const usuario = await usuarioDeLaSesion(cliente);
  const archivoId = archivoDeLaFicha(ficha, usuario, actaId);
  if (!archivoId) throw new ErrorFotoActa(400, "La subida venció. Vuelve a elegir el archivo.");
  try {
    await confirmarArchivoSubido(archivoId);
  } catch {
    throw new ErrorFotoActa(500, "La foto no llegó completa. Vuelve a intentarlo.");
  }
  const { data, error: poner } = await ponerFotoActaEnLaBase(cliente, actaId, archivoId, x);
  if (poner || !data) throw deLaBase(poner ?? {});
  const p = data as { subida_en: string; por: string };
  return { subidaEn: p.subida_en, por: p.por };
}

/**
 * La que se eligió y al final no se puso: su archivo se da de baja (la sesión, app.fn_descartar_foto_acta). Con la ficha
 * de esa persona y esa acta, aunque ya haya vencido.
 */
export async function descartarFotoActaSubida(
  cliente: ClienteSupabase,
  actaId: string,
  ficha: string,
): Promise<void> {
  const archivoId = archivoDeLaFicha(ficha, await usuarioDeLaSesion(cliente), actaId, 0);
  if (!archivoId) return;
  const { error } = await descartarFotoActaEnLaBase(cliente, actaId, archivoId);
  if (error) throw deLaBase(error);
}

/** Dirección firmada (60 s) de la foto, o null si el acta no tiene. */
export async function direccionFotoActa(
  cliente: ClienteSupabase,
  actaId: string,
): Promise<string | null> {
  const { data, error } = await fotoActaEnLaBase(cliente, actaId);
  if (error && codigoDeSqlstate(error.code) === "no_encontrado") return null;
  if (error || !data) throw deLaBase(error ?? {});
  const f = data as { bucket: string; ruta: string };
  const { data: firmada, error: e2 } = await clientePrivilegiado()
    .storage.from(f.bucket)
    .createSignedUrl(f.ruta, 60);
  if (e2 || !firmada) throw new ErrorFotoActa(500, "No se pudo abrir la foto.");
  return firmada.signedUrl;
}
