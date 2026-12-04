"use client";

import type { ReactNode } from "react";
import { clases, Icono } from "@/componentes/ui";
import { descargar } from "./entrega";

/**
 * Lo que pasó con la entrega de un PDF (se abrió el diálogo, se canceló, el teléfono no dejó…) y
 * las otras salidas, siempre a la mano: «Abrir el documento» (pestaña nueva con el visor del
 * navegador, desde donde también se imprime o se comparte) y «Descargar». Nunca un silencio.
 */
export function PanelEntrega({
  mensaje,
  tono = "info",
  url,
  nombre,
  alAbrir,
  children,
}: {
  mensaje: ReactNode;
  tono?: "info" | "atencion";
  /** URL de objeto del PDF que se entrega (null mientras no hay). */
  url: string | null;
  nombre: string;
  /** Se abrió el documento en otra pestaña (p. ej. para preguntar después si se imprimió). */
  alAbrir?: () => void;
  children?: ReactNode;
}) {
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
          <a
            href={url}
            target="_blank"
            onClick={() => alAbrir?.()}
            className="inline-flex min-h-toque items-center font-semibold text-acento"
            data-abrir-documento=""
          >
            Abrir el documento
          </a>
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
