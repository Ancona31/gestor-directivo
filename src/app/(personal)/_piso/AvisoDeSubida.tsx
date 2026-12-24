"use client";

import type { ReactNode } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import type { Subida } from "./cola-de-subidas";

/** «No se guardó · Reintentar» (o no se sabe), con su motivo. */
export function AvisoDeSubida({
  subida,
  de,
  alReintentar,
  otra,
}: {
  subida: Subida;
  /** Qué es y de quién, donde no se ve su hoja. */
  de?: string;
  alReintentar: () => void;
  /** Otro botón, además de «Reintentar». */
  otra?: ReactNode;
}) {
  return (
    <Aviso
      tono={subida.reintentable ? "atencion" : "error"}
      anunciar="urgente"
      titulo={subida.estado === "no-sabemos" ? "No sabemos si se guardó" : "No se guardó"}
      accion={
        subida.reintentable || otra ? (
          <div className="flex flex-wrap gap-2">
            {subida.reintentable ? (
              <Boton variante="tintado" tamano="compacto" onClick={alReintentar}>
                Reintentar
              </Boton>
            ) : null}
            {otra}
          </div>
        ) : undefined
      }
    >
      {de ? <span className="block font-semibold text-texto">{de}</span> : null}
      {subida.motivo}
    </Aviso>
  );
}
