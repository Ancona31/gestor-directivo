import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  fotoActaEnLaBase,
  ponerFotoActaEnLaBase,
  reservarFotoActaEnLaBase,
} from "@/lib/datos/quirofano/colegiada-enlace";
import { confirmarArchivoSubido } from "./archivos";
import { clientePrivilegiado } from "./cliente";

/**
 * Foto del acta firmada de la colegiada (E4C, 0992; opcional: «se puede subir una foto del acta
 * firmada»). El almacén es el privado de los archivos (bucket «evidencia», reglas de 0018, sin
 * tocar sus archivos); el moderador no tiene servicio de Piso en su sesión, así que la subida y la
 * lectura van por aquí. Sin ids libres:
 *   1. la SESIÓN reserva (app.fn_reservar_foto_acta: moderador y acta de SU unidad; la base fija
 *      la ruta <anfitrión>/otro/<año>/<mes>/<id>.<ext> y el tipo y tamaño permitidos);
 *   2. solo entonces la clave sube a ESA ruta (la que devolvió la base, nunca una del cliente) y
 *      confirma con su SHA-256 (calculado aquí);
 *   3. la misma sesión la pone en el acta (app.fn_poner_foto_acta comprueba el archivo).
 * Ver: la sesión pregunta dónde está (app.foto_acta: quien ve la colegiada, anota la lectura) y
 * la clave firma una dirección de 60 segundos.
 */

export class ErrorFotoActa extends Error {
  constructor(
    readonly estado: 400 | 403 | 404 | 500,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorFotoActa";
  }
}

function deLaBase(e: { code?: string; message?: string }): ErrorFotoActa {
  if (e.code === "42501") return new ErrorFotoActa(403, "Solo el moderador de la colegiada.");
  if (e.code === "P0002") return new ErrorFotoActa(404, "Esa acta ya no está.");
  if (e.code === "22023")
    return new ErrorFotoActa(400, "La foto va en JPG, PNG, WEBP o PDF, de hasta 20 MB.");
  return new ErrorFotoActa(500, "No se pudo subir la foto. Vuelve a intentarlo.");
}

export async function subirFotoActa(
  cliente: ClienteSupabase,
  actaId: string,
  bytes: Uint8Array,
  mime: string,
): Promise<{ subidaEn: string; por: string }> {
  const { data: reserva, error } = await reservarFotoActaEnLaBase(
    cliente,
    actaId,
    mime,
    bytes.byteLength,
  );
  if (error || !reserva) throw deLaBase(error ?? {});
  const r = reserva as { archivo_id: string; bucket: string; ruta: string };
  const { error: subida } = await clientePrivilegiado()
    .storage.from(r.bucket)
    .upload(r.ruta, bytes, { contentType: mime, cacheControl: "0", upsert: false });
  if (subida) throw new ErrorFotoActa(500, "No se pudo subir la foto. Vuelve a intentarlo.");
  await confirmarArchivoSubido(r.archivo_id);
  const { data, error: poner } = await ponerFotoActaEnLaBase(cliente, actaId, r.archivo_id);
  if (poner || !data) throw deLaBase(poner ?? {});
  const p = data as { subida_en: string; por: string };
  return { subidaEn: p.subida_en, por: p.por };
}

/** Dirección firmada (60 s) de la foto, o null si el acta no tiene. */
export async function direccionFotoActa(
  cliente: ClienteSupabase,
  actaId: string,
): Promise<string | null> {
  const { data, error } = await fotoActaEnLaBase(cliente, actaId);
  if (error?.code === "P0002") return null;
  if (error || !data) throw deLaBase(error ?? {});
  const f = data as { bucket: string; ruta: string };
  const { data: firmada, error: e2 } = await clientePrivilegiado()
    .storage.from(f.bucket)
    .createSignedUrl(f.ruta, 60);
  if (e2 || !firmada) throw new ErrorFotoActa(500, "No se pudo abrir la foto.");
  return firmada.signedUrl;
}
