"use client";

import type { ReactNode } from "react";
import { clases, Icono } from "@/componentes/ui";
import { leerEntorno, sinVentanasUtiles } from "./camino";
import { descargar } from "./entrega";

/**
 * Lo que pasó con la entrega de un PDF (se abrió el diálogo, se canceló, el teléfono no dejó…) y
 * las otras salidas, siempre a la mano: «Abrir el documento» (pestaña nueva con el visor del
 * navegador, desde donde también se imprime o se comparte) y «Descargar». Nunca un silencio.
 *
 * En la app instalada de un iPad o iPhone (pantalla de inicio), «Abrir el documento» era un
 * callejón: iOS abre el PDF en una vista aparte cuyos botones no imprimen ni comparten un documento
 * `blob:` de la app. Ahí, en su lugar, «Compartir o imprimir» (la hoja de compartir con el PDF, que
 * trae «Imprimir») si quien llama la ofrece (`alCompartir`, llamado directo desde el toque).
 */
export function PanelEntrega({
  mensaje,
  tono = "info",
  url,
  nombre,
  alAbrir,
  alCompartir,
  children,
}: {
  mensaje: ReactNode;
  tono?: "info" | "atencion";
  /** URL de objeto del PDF que se entrega (null mientras no hay). */
  url: string | null;
  nombre: string;
  /** Se abrió el documento en otra pestaña (p. ej. para preguntar después si se imprimió). */
  alAbrir?: () => void;
  /** Abre la hoja de compartir con el PDF (en la app instalada de iOS, en vez de abrirlo). */
  alCompartir?: () => void;
  children?: ReactNode;
}) {
  const instalada = typeof window !== "undefined" && sinVentanasUtiles(leerEntorno(false));
  return (
    <div
      role={tono === "atencion" ? "alert" : "status"}
      data-panel-entrega={tono}
      className={clases(
        "flex flex-col gap-2 rounded-[12px] px-3.5 py-3 text-subencabezado esquina-continua",
        tono === "atencion" ? "bg-naranja-suave text-texto" : "bg-relleno text-texto",
      )}
    >
      <p className="flex items-start gap-2">
        <Icono
          nombre={tono === "atencion" ? "atencion" : "imprimir"}
          tamano={16}
          className={clases("mt-0.5 shrink-0", tono === "atencion" && "text-naranja-texto")}
        />
        <span>{mensaje}</span>
      </p>
      {children}
      {url ? (
        <p className="flex flex-wrap gap-x-5 gap-y-1 pl-6">
          {!instalada ? (
            <a
              href={url}
              target="_blank"
              onClick={() => alAbrir?.()}
              className="inline-flex min-h-toque items-center font-semibold text-acento"
              data-abrir-documento=""
            >
              Abrir el documento
            </a>
          ) : alCompartir ? (
            <button
              type="button"
              onClick={alCompartir}
              className="inline-flex min-h-toque items-center font-semibold text-acento"
              data-compartir-documento=""
            >
              Compartir o imprimir
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => descargar(url, nombre)}
            className="inline-flex min-h-toque items-center font-semibold text-acento"
            data-descargar-documento=""
          >
            Descargar
          </button>
        </p>
      ) : null}
    </div>
  );
}
