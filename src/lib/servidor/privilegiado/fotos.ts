import type { ClienteSupabase } from "@/lib/datos/cookies";
import { fotoPerfilComoWebp } from "@/lib/servidor/foto-perfil-imagen";
import {
  BUCKET_PERFILES,
  ErrorFotos,
  confirmarFoto,
  reservarFoto,
} from "@/lib/servidor/fotos-perfil";
import { clientePrivilegiado } from "./cliente";

/**
 * Foto de perfil con la clave secreta (0809). Solo una cosa: subir el objeto al bucket privado
 * «perfiles», donde la app no tiene política de inserción. Sin ids libres:
 *   1. los bytes se revisan por contenido y se vuelven a codificar (WebP 512 px, sin EXIF);
 *   2. la SESIÓN de quien llama reserva la foto (app.fn_reservar_foto: su teléfono desbloqueado o
 *      su cuenta de jefe; la base arma la ruta <unidad>/<servicio>/<persona>/<id>.webp);
 *   3. solo entonces la clave sube a ESA ruta (la que devolvió la base, nunca una del cliente);
 *   4. la misma sesión confirma (app.fn_confirmar_foto: comprueba el objeto y retira la anterior).
 * Quitar una foto no necesita la clave (se marca retirada con la sesión: ../fotos-perfil.ts).
 */
export async function subirMiFoto(cliente: ClienteSupabase, bytes: Uint8Array): Promise<string> {
  const webp = await fotoPerfilComoWebp(bytes);
  const reserva = await reservarFoto(cliente);
  const { error } = await clientePrivilegiado()
    .storage.from(BUCKET_PERFILES)
    .upload(reserva.ruta, webp, { contentType: "image/webp", cacheControl: "0", upsert: false });
  if (error) throw new ErrorFotos(500, "No se pudo subir la foto. Vuelve a intentarlo.");
  return confirmarFoto(cliente, reserva.id);
}
