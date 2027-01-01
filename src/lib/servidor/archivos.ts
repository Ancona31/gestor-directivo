import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/tipos/bd";
import type { Archivo } from "@/lib/archivos/reglas";
import { confirmarArchivoSubido } from "@/lib/servidor/privilegiado/archivos";

export { abrirArchivos } from "@/lib/servidor/abrir-archivos";
export {
  urlDeLectura,
  urlsDeLectura,
  type DireccionDeArchivo,
} from "@/lib/servidor/privilegiado/lectura-de-archivos";

/**
 * Archivos desde el servidor de la app (F0-14, migración 0018), siempre con el cliente de la
 * SESIÓN del usuario (clienteServidor()): la RLS de archivos y las políticas de Storage deciden.
 * La clave secreta solo entra para confirmar (hash calculado aquí, no declarado por el cliente) y para
 * firmar lo que la sesión ya abrió (privilegiado/lectura-de-archivos.ts): el navegador nunca lee de Storage
 * por su cuenta (1533).
 *
 * Flujo de una foto (adjuntos.ts, quirofano/solicitud-externa.ts):
 *   1. navegador: comprimirFoto() (src/lib/archivos/comprimir.ts)
 *   2. servidor:  la reserva de lo que se sube (p. ej. prepararSubidaAdjunto()) → bucket, ruta y token de
 *                 subida (válido 2 h). La base pone los topes por persona y por servicio (1541).
 *   3. navegador: cliente.storage.from(bucket).uploadToSignedUrl(ruta, token, foto,
 *                 { contentType: mime, cacheControl: "0" })  — directo a Storage, sin pasar
 *                 por Vercel; cacheControl "0" para que el navegador no guarde la foto al leerla
 *   4. servidor:  confirmarSubida()
 * Para mostrarla: urlDeLectura() → URL firmada de pocos segundos. No se guarda ni se cachea
 * (el service worker, public/sw.js, solo atiende navegaciones y los estáticos del OCR local).
 */

type Cliente = SupabaseClient<Database>;

export interface SubidaPreparada {
  archivoId: string;
  bucket: string;
  ruta: string;
  /** Token para uploadToSignedUrl (Storage lo acepta durante 2 h). */
  token: string;
  /** URL de subida firmada (PUT), por si el cliente no usa supabase-js. */
  urlFirmada: string;
}

/**
 * Confirma una subida de esta sesión: la reserva pendiente solo la ve quien la hizo (RLS), así
 * que nadie confirma lo ajeno. Devuelve la fila con su SHA-256.
 */
export async function confirmarSubida(cliente: Cliente, archivoId: string): Promise<Archivo> {
  const { data, error } = await cliente
    .from("archivos")
    .select("id, subido_en")
    .eq("id", archivoId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el archivo: ${error.message}`);
  if (!data) throw new Error("Archivo no encontrado");
  return confirmarArchivoSubido(archivoId);
}
