"use client";

import { entornoPublicoSupabase } from "@/lib/datos/entorno";

/** Error de red al subir: lo capturado se conserva y se puede reintentar. */
export class SubidaInterrumpida extends Error {}

/**
 * Sube un archivo a Storage con la URL firmada de subida (PUT), con progreso real (XHR: fetch no
 * da progreso de subida). El cuerpo va crudo con su tipo; sin caché ("max-age=0"). La URL ya
 * lleva el token de esa ruta: no se manda la sesión.
 */
export function subirConProgreso(
  urlFirmada: string,
  archivo: Blob,
  mime: string,
  alAvanzar: (fraccion: number) => void,
  senal?: AbortSignal,
): Promise<void> {
  return new Promise((resolver, rechazar) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", urlFirmada);
    xhr.setRequestHeader("content-type", mime);
    xhr.setRequestHeader("cache-control", "max-age=0");
    xhr.setRequestHeader("x-upsert", "false");
    try {
      xhr.setRequestHeader("apikey", entornoPublicoSupabase().clavePublica);
    } catch {
      // Sin entorno público: la URL firmada basta.
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) alAvanzar(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        alAvanzar(1);
        resolver();
      } else if (xhr.status === 409 || /already exists|Duplicate/i.test(xhr.responseText)) {
        // Un reintento después de una subida que sí llegó: ya está.
        alAvanzar(1);
        resolver();
      } else {
        rechazar(new Error(`Storage respondió ${xhr.status}`));
      }
    };
    xhr.onerror = () => rechazar(new SubidaInterrumpida("Se interrumpió la subida"));
    xhr.onabort = () => rechazar(new SubidaInterrumpida("Se canceló la subida"));
    senal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(archivo);
  });
}

/**
 * Nombre neutro para descargar o compartir: sin nombre, NSS ni cama del paciente (el archivo
 * puede reenviarse fuera de la plataforma). "estudio-rx-2026-11-29.jpg", "documento-2026-11-29.pdf".
 */
export function nombreNeutro(a: {
  tipo: "estudio" | "documento";
  modalidad: string | null;
  fecha: string | null;
  subido_en: string;
  mime: string;
}): string {
  const fecha = (a.fecha ?? a.subido_en).slice(0, 10);
  const ext = a.mime === "application/pdf" ? "pdf" : a.mime === "image/png" ? "png" : "jpg";
  return a.tipo === "estudio"
    ? `estudio-${a.modalidad ?? "otro"}-${fecha}.${ext}`
    : `documento-${fecha}.${ext}`;
}
