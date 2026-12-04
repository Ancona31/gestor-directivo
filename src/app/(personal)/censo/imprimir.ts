"use client";

import type { PresentacionImpreso } from "@/lib/dominio/censo/vista";
import type { OpcionesImpreso } from "@/lib/dominio/censo/opciones-impreso";

export type { PresentacionImpreso };

/** El PDF del censo del servicio de la sesión (src/app/api/censo/impreso/route.ts). */
export const RUTA_CENSO_IMPRESO = "/api/censo/impreso";

// Cómo sale el PDF (diálogo de impresión, hoja de compartir, pestaña o descarga): ver
// src/componentes/impresion/entrega.ts. `descargar` se sigue exportando aquí para quien ya lo usaba.
export { descargar } from "@/componentes/impresion/entrega";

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
