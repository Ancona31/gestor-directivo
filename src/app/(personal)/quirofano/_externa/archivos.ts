"use client";

import { comprimirFoto } from "@/lib/archivos/comprimir";
import { BYTES_POR_ARCHIVO } from "@/lib/dominio/quirofano/solicitud-externa";
import type { PuntoProtocolo } from "@/lib/dominio/quirofano/vigencias";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import {
  confirmarArchivoExterna,
  prepararArchivoExterna,
} from "@/lib/servidor/quirofano/solicitud-externa";
import { subirConProgreso } from "@/app/(personal)/_piso/subida";

/**
 * Archivos del protocolo de consulta externa: un PDF tal cual, o una captura (foto o pantalla)
 * que aquí se comprime y se vuelve un PDF de una página, como los documentos de Piso
 * (useFotoComoPdf). Después: reserva en la base, subida directa a Storage con la URL firmada y
 * confirmación con el SHA-256 del servidor. Nada público.
 */

export type ArchivoElegido = {
  /** Para la lista (nombre del archivo que eligió el médico). */
  nombre: string;
  /**
   * El PDF que se va a subir, convirtiéndose desde que se eligió: al enviar ya está. Vive solo en la
   * memoria de esta pantalla; quitar el archivo de la lista lo descarta.
   */
  pdf: Promise<Blob>;
  /**
   * Solo fotos: la foto tal como se eligió (de ella parte siempre «Recortar») y la vista previa
   * del recorte (URL local `blob:`, se suelta al quitarla).
   */
  original?: File;
  vista?: string;
};

/** La foto recortada (JPEG) como archivo, con el nombre que eligió el médico. */
export function archivoRecortado(recortada: Blob, nombre: string): File {
  return new File([recortada], nombre.replace(/\.[^./]*$/, "") + ".jpg", { type: "image/jpeg" });
}

export function esArchivoAdmitido(f: File): boolean {
  return f.type === "application/pdf" || f.type.startsWith("image/");
}

/** El PDF que se sube: el mismo, o la captura convertida. */
export async function comoPdf(f: File): Promise<Blob> {
  if (f.type === "application/pdf") {
    if (f.size > BYTES_POR_ARCHIVO) throw new Error("El PDF pesa más de 10 MB.");
    return f;
  }
  const jpeg = await comprimirFoto(f, { ladoMaximo: 2000, calidad: 0.8 }).catch(() => {
    throw new Error("No se pudo leer la imagen. Prueba con otra captura o con un PDF.");
  });
  const { pdfDeJpegs } = await import("@/lib/archivos/pdf-fotos");
  const pdf = new Blob(
    [pdfDeJpegs([{ bytes: new Uint8Array(await jpeg.arrayBuffer()) }]) as BlobPart],
    {
      type: "application/pdf",
    },
  );
  if (pdf.size > BYTES_POR_ARCHIVO) throw new Error("La captura pesa más de 10 MB.");
  return pdf;
}

/** Un archivo elegido, con su PDF ya en marcha. */
export function elegido(
  nombre: string,
  archivo: File,
  foto: Pick<ArchivoElegido, "original" | "vista"> = {},
): ArchivoElegido {
  const pdf = comoPdf(archivo);
  // Si no se pudo convertir se dice al subirlo; aquí solo se evita el error suelto.
  pdf.catch(() => {});
  return { nombre, pdf, ...foto };
}

/** Sube un archivo a un punto de una solicitud ya enviada. Devuelve el error en llano o null. */
export async function subirArchivoDePunto(
  solicitudId: string,
  punto: PuntoProtocolo,
  f: File | Promise<Blob>,
  alAvanzar: (fraccion: number) => void = () => {},
): Promise<string | null> {
  try {
    const pdf = await (f instanceof File ? comoPdf(f) : f);
    const r = await prepararArchivoExterna(solicitudId, punto, pdf.size);
    if (!r.ok) return r.error;
    await subirConProgreso(r.valor.urlFirmada, pdf, "application/pdf", alAvanzar);
    const c = await confirmarArchivoExterna(r.valor.archivoId);
    return c.ok ? null : c.error;
  } catch (e) {
    // Los de aquí (tamaño, imagen ilegible, subida cortada) ya vienen en llano; los de la red, no.
    const generico = siFallaLaAccion(() => "No se pudo subir el archivo.")(e);
    return e instanceof Error && !(e instanceof TypeError) && !/^Storage respondió/.test(e.message)
      ? e.message
      : generico;
  }
}
