"use client";

import type { PresentacionImpreso } from "@/lib/dominio/censo/vista";
import type { OpcionesImpreso } from "@/lib/dominio/censo/opciones-impreso";

export type { PresentacionImpreso };

/** El PDF del censo del servicio de la sesión (src/app/api/censo/impreso/route.ts). */
export const RUTA_CENSO_IMPRESO = "/api/censo/impreso";

/**
 * Cómo se entrega el PDF ya generado (el de la vista previa del modal; no se pide otra vez):
 *  - "imprimir": escritorio con visor de PDF. El PDF ya está en el marco de la vista previa y se
 *    imprime desde ahí (el diálogo de impresión del sistema).
 *  - "compartir": teléfono con hoja de compartir archivos (Safari iOS, también instalada en la
 *    pantalla de inicio, y Chrome Android): trae «Imprimir», «Guardar en Archivos», AirDrop…
 *  - "descargar": sin visor de PDF (algunos navegadores, el «headless shell» del CI) o teléfono
 *    sin hoja de compartir archivos: se descarga el archivo.
 */
export type EntregaImpreso = "imprimir" | "compartir" | "descargar";

export function entregaPara(
  pantalla: "escritorio" | "telefono",
  puedeCompartirArchivos: boolean,
  hayVisorPDF: boolean,
): EntregaImpreso {
  if (pantalla === "escritorio") return hayVisorPDF ? "imprimir" : "descargar";
  return puedeCompartirArchivos ? "compartir" : "descargar";
}

export function puedeCompartir(archivo: File): boolean {
  try {
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [archivo] });
  } catch {
    return false;
  }
}

/** `pdfViewerEnabled` es el estándar para saber si el navegador muestra PDF incrustados. */
export function hayVisorPDF(): boolean {
  return typeof navigator !== "undefined" && navigator.pdfViewerEnabled !== false;
}

export function descargar(url: string, nombre: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
}

function nombreDeArchivo(r: Response): string {
  const m = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "");
  return m?.[1] ?? "censo.pdf";
}

export interface VistaPrevia {
  blob: Blob;
  nombre: string;
  /** Los que salen en el papel. */
  pacientes: number;
  /** Todos los del censo. */
  total: number;
  hojas: number;
}

/**
 * Pide el PDF real al servidor con lo que está en pantalla y las opciones del modal. Cada cambio de
 * opción cancela la petición anterior (`senal`). Un error del servidor llega como Error con su
 * mensaje (texto plano, corto).
 */
export async function pedirVistaPrevia(
  presentacion: PresentacionImpreso,
  opciones: OpcionesImpreso,
  senal: AbortSignal,
): Promise<VistaPrevia> {
  const r = await fetch(RUTA_CENSO_IMPRESO, {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...presentacion, opciones }),
    signal: senal,
  });
  if (!r.ok) {
    const texto = r.headers.get("Content-Type")?.startsWith("text/plain")
      ? (await r.text()).slice(0, 200)
      : "";
    throw new Error(texto || "No se pudo generar el censo. Vuelve a intentarlo.");
  }
  const blob = await r.blob();
  const numero = (h: string) => Number(r.headers.get(h) ?? 0) || 0;
  return {
    blob,
    nombre: nombreDeArchivo(r),
    pacientes: numero("X-Censo-Pacientes"),
    total: numero("X-Censo-Total"),
    hojas: numero("X-Censo-Hojas"),
  };
}
