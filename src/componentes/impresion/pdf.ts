"use client";

import { RUTA_DECODIFICADORES_PDFJS, RUTA_WORKER_PDFJS } from "./recursos";

/**
 * Hojas de un PDF dibujadas como imágenes con pdf.js (local, ver recursos.ts). Sirve para dos
 * cosas que el visor de PDF del navegador no hace bien:
 *  - La vista previa con TODAS las hojas: Safari de iOS pinta solo la primera hoja de un PDF dentro
 *    de un <iframe>, y el «headless shell» del CI no tiene visor.
 *  - Imprimir en escritorio con el diálogo del sistema siempre: `print()` sobre un <iframe> con el
 *    visor de PDF (un plugin aparte en Chrome) a veces no hace nada y sin error.
 * Se carga solo al abrir un modal de impresión (import dinámico).
 */

type Pdfjs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let carga: Promise<Pdfjs> | null = null;

export function cargarPdfjs(): Promise<Pdfjs> {
  carga ??= import("pdfjs-dist/legacy/build/pdf.mjs").then(
    (m) => {
      m.GlobalWorkerOptions.workerSrc = RUTA_WORKER_PDFJS;
      return m;
    },
    (e) => {
      carga = null;
      throw e;
    },
  );
  return carga;
}

/** Abre un PDF ya en memoria. Quien lo abre lo suelta con `destroy()`. */
export async function abrirPdf(datos: Uint8Array) {
  const pdfjs = await cargarPdfjs();
  return pdfjs.getDocument({
    data: datos,
    useSystemFonts: true,
    wasmUrl: RUTA_DECODIFICADORES_PDFJS,
  });
}

/** Una hoja ya dibujada: imagen (URL de objeto) y su tamaño de papel en puntos (1/72"). */
export interface HojaDibujada {
  url: string;
  anchoPt: number;
  altoPt: number;
}

export class Cancelado extends Error {
  constructor() {
    super("cancelado");
    this.name = "AbortError";
  }
}

/**
 * Dibuja cada hoja del PDF a `ppp` puntos por pulgada (con un máximo de píxeles por lado) y avisa
 * hoja por hoja (`alHoja`) para que la primera se vea pronto. Las imágenes son PNG en URLs de
 * objeto: quien las recibe las libera con `liberarHojas`. El lienzo se suelta en cuanto la hoja
 * queda en imagen (Safari de iOS limita la memoria de los lienzos).
 */
export async function dibujarHojas(
  datos: Blob,
  {
    ppp,
    maxLado = 4096,
    senal,
    alHoja,
    cederA,
  }: {
    ppp: number;
    maxLado?: number;
    senal?: AbortSignal;
    alHoja?: (indice: number, hoja: HojaDibujada, total: number) => void;
    /** Algo más urgente en curso: antes de cada hoja se espera a que termine (nunca rechaza). */
    cederA?: () => Promise<unknown> | null;
  },
): Promise<HojaDibujada[]> {
  const tarea = await abrirPdf(new Uint8Array(await datos.arrayBuffer()));
  const hojas: HojaDibujada[] = [];
  try {
    if (senal?.aborted) throw new Cancelado();
    const doc = await tarea.promise;
    for (let n = 1; n <= doc.numPages; n++) {
      await cederA?.();
      if (senal?.aborted) throw new Cancelado();
      const pagina = await doc.getPage(n);
      const base = pagina.getViewport({ scale: 1 });
      const escala = Math.min(ppp / 72, maxLado / Math.max(base.width, base.height));
      const vista = pagina.getViewport({ scale: escala });
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.ceil(vista.width);
      lienzo.height = Math.ceil(vista.height);
      await pagina.render({ canvas: lienzo, viewport: vista, background: "#ffffff" }).promise;
      pagina.cleanup();
      const imagen = await new Promise<Blob>((listo, falla) =>
        lienzo.toBlob((b) => (b ? listo(b) : falla(new Error("Sin imagen"))), "image/png"),
      );
      lienzo.width = 0;
      lienzo.height = 0;
      const hoja = { url: URL.createObjectURL(imagen), anchoPt: base.width, altoPt: base.height };
      hojas.push(hoja);
      if (senal?.aborted) throw new Cancelado();
      alHoja?.(n - 1, hoja, doc.numPages);
    }
    return hojas;
  } catch (e) {
    liberarHojas(hojas);
    throw e;
  } finally {
    void tarea.destroy();
  }
}

export function liberarHojas(hojas: readonly HojaDibujada[] | null | undefined) {
  for (const h of hojas ?? []) URL.revokeObjectURL(h.url);
}
