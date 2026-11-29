import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/tipos/bd";
import { segundosDeLectura, type Archivo, type TipoArchivo } from "@/lib/archivos/reglas";
import { confirmarArchivoSubido } from "@/lib/servidor/privilegiado/archivos";

/**
 * Archivos desde el servidor de la app (F0-14, migración 0018), siempre con el cliente de la
 * SESIÓN del usuario (clienteServidor()): la RLS de archivos y las políticas de Storage deciden.
 * La clave secreta solo entra para confirmar (hash calculado aquí, no declarado por el cliente).
 *
 * Flujo de una foto (cartilla, hoja de consumo):
 *   1. navegador: comprimirFoto() (src/lib/archivos/comprimir.ts)
 *   2. servidor:  prepararSubida() → bucket, ruta y token de subida (válido 2 h)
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

/** Reserva el archivo y pide a Storage la URL firmada de subida para esa ruta. */
export async function prepararSubida(
  cliente: Cliente,
  entrada: {
    tipo: TipoArchivo;
    mime: string;
    bytes: number;
    recurso?: { tipo: string; id: string };
  },
): Promise<SubidaPreparada> {
  const { data: reservado, error } = await cliente.schema("app").rpc("fn_reservar_archivo", {
    p_tipo: entrada.tipo,
    p_mime: entrada.mime,
    p_bytes: entrada.bytes,
    p_recurso_tipo: entrada.recurso?.tipo,
    p_recurso_id: entrada.recurso?.id,
  });
  if (error || !reservado) {
    throw new Error(`No se pudo reservar el archivo: ${error?.message ?? "sin fila"}`);
  }
  // Con la sesión del usuario: Storage evalúa la política de inserción (solo la ruta reservada).
  const { data: firmada, error: errorFirma } = await cliente.storage
    .from(reservado.bucket)
    .createSignedUploadUrl(reservado.ruta);
  if (errorFirma || !firmada) {
    throw new Error(`Storage no firmó la subida: ${errorFirma?.message ?? "sin URL"}`);
  }
  return {
    archivoId: reservado.id,
    bucket: reservado.bucket,
    ruta: reservado.ruta,
    token: firmada.token,
    urlFirmada: firmada.signedUrl,
  };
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

/**
 * URL firmada de lectura de corta vida (60 s por omisión, 10 s a 5 min). La base comprueba la
 * RLS de la fila dueña y registra la apertura en auditoria.lecturas; Storage vuelve a evaluar
 * su política al firmar.
 */
export async function urlDeLectura(
  cliente: Cliente,
  archivoId: string,
  opciones: {
    segundos?: number;
    accion?: "ver" | "exportar" | "reimprimir";
    descarga?: boolean;
  } = {},
): Promise<{ url: string; mime: string; caducaEn: Date }> {
  const segundos = segundosDeLectura(opciones.segundos);
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_abrir_archivo", { p_archivo: archivoId, p_accion: opciones.accion ?? "ver" });
  const abierto = data?.[0];
  if (error || !abierto) {
    throw new Error(`Archivo no disponible: ${error?.message ?? "sin acceso"}`);
  }
  const { data: firmada, error: errorFirma } = await cliente.storage
    .from(abierto.bucket)
    .createSignedUrl(abierto.ruta, segundos, opciones.descarga ? { download: true } : undefined);
  if (errorFirma || !firmada) {
    throw new Error(`Storage no firmó la lectura: ${errorFirma?.message ?? "sin URL"}`);
  }
  return {
    url: firmada.signedUrl,
    mime: abierto.mime,
    caducaEn: new Date(Date.now() + segundos * 1000),
  };
}
