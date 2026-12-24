import { createHash } from "node:crypto";
import { byteaDeHex, type Archivo, type TipoArchivo } from "@/lib/archivos/reglas";
import { clientePrivilegiado } from "./cliente";
import { guardarMiniatura, llevaMiniatura } from "./miniaturas";

/**
 * Archivos con la clave secreta (F0-14, migración 0018). Solo dos cosas:
 * - confirmar una subida: descargar el objeto, calcular su SHA-256 aquí (no lo declara el
 *   cliente) y dejar que la base compruebe tamaño y tipo contra lo reservado; si es una foto
 *   adjunta, de paso su miniatura;
 * - subir lo que genera el servidor sin usuario (PDF del snapshot, reportes, respaldos).
 * Quién puede pedir cada cosa ya lo decidió la sesión del usuario antes de llegar aquí.
 */

function sha256Hex(contenido: Uint8Array): string {
  return createHash("sha256").update(contenido).digest("hex");
}

/** Descarga el objeto reservado, calcula su SHA-256 y confirma la fila. Idempotente. */
export async function confirmarArchivoSubido(archivoId: string): Promise<Archivo> {
  const bd = clientePrivilegiado();
  const { data: fila, error: errorFila } = await bd
    .from("archivos")
    .select("bucket, ruta, tipo, mime")
    .eq("id", archivoId)
    .maybeSingle();
  if (errorFila) throw new Error(`No se pudo leer el archivo: ${errorFila.message}`);
  if (!fila) throw new Error("Archivo no encontrado");

  const { data: objeto, error: errorDescarga } = await bd.storage
    .from(fila.bucket)
    .download(fila.ruta);
  if (errorDescarga || !objeto) {
    throw new Error(`El archivo no está en Storage: ${errorDescarga?.message ?? "vacío"}`);
  }
  const contenido = new Uint8Array(await objeto.arrayBuffer());
  const hex = sha256Hex(contenido);
  // Antes de confirmar, que es lo que avisa a las demás pantallas: la encuentran ya hecha. Si falla,
  // el archivo se confirma igual.
  if (llevaMiniatura(fila)) await guardarMiniatura(bd, archivoId, contenido);

  const { data, error } = await bd
    .schema("app")
    .rpc("fn_confirmar_archivo", { p_archivo: archivoId, p_sha256: byteaDeHex(hex) });
  if (error || !data)
    throw new Error(`fn_confirmar_archivo falló: ${error?.message ?? "sin fila"}`);
  return data;
}

/**
 * Sube un archivo generado por el servidor (snapshot, reporte, respaldo…) a la carpeta del
 * servicio y lo deja confirmado con su SHA-256.
 */
export async function subirArchivoDelServidor(entrada: {
  servicioId: string;
  tipo: TipoArchivo;
  mime: string;
  contenido: Uint8Array;
  recurso?: { tipo: string; id: string };
}): Promise<Archivo> {
  const bd = clientePrivilegiado();
  const { data: reservado, error } = await bd.schema("app").rpc("fn_reservar_archivo_servidor", {
    p_servicio: entrada.servicioId,
    p_tipo: entrada.tipo,
    p_mime: entrada.mime,
    p_bytes: entrada.contenido.byteLength,
    p_recurso_tipo: entrada.recurso?.tipo,
    p_recurso_id: entrada.recurso?.id,
  });
  if (error || !reservado) {
    throw new Error(`fn_reservar_archivo_servidor falló: ${error?.message ?? "sin fila"}`);
  }
  const { error: errorSubida } = await bd.storage
    .from(reservado.bucket)
    .upload(reservado.ruta, entrada.contenido, {
      contentType: entrada.mime,
      cacheControl: "0",
      upsert: false,
    });
  if (errorSubida) throw new Error(`No se pudo subir a Storage: ${errorSubida.message}`);

  const { data, error: errorConfirmar } = await bd.schema("app").rpc("fn_confirmar_archivo", {
    p_archivo: reservado.id,
    p_sha256: byteaDeHex(sha256Hex(entrada.contenido)),
  });
  if (errorConfirmar || !data) {
    throw new Error(`fn_confirmar_archivo falló: ${errorConfirmar?.message ?? "sin fila"}`);
  }
  return data;
}
