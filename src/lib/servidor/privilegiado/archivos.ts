import { createHash } from "node:crypto";
import { byteaDeHex, type Archivo } from "@/lib/archivos/reglas";
import { clientePrivilegiado } from "./cliente";
import { guardarMiniatura, llevaMiniatura } from "./miniaturas";

/**
 * Archivos con la clave secreta (F0-14, migración 0018). Solo confirmar una subida: descargar el
 * objeto, calcular su SHA-256 aquí (no lo declara el cliente) y dejar que la base compruebe tamaño y
 * tipo contra lo reservado; si es una foto adjunta, de paso su miniatura.
 * Quién puede pedirlo ya lo decidió la sesión del usuario antes de llegar aquí.
 */

function sha256Hex(contenido: Uint8Array): string {
  return createHash("sha256").update(contenido).digest("hex");
}

/** Descarga el objeto reservado, calcula su SHA-256 y confirma la fila. Idempotente. */
export async function confirmarArchivoSubido(archivoId: string): Promise<Archivo> {
  const bd = clientePrivilegiado();
  const { data: fila, error: errorFila } = await bd
    .from("archivos")
    .select("bucket, ruta")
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
