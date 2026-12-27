"use client";

import type { ReactNode } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";

/** La solicitud de un pedido en papel (su vale): vista previa y un botón para imprimirla. No se abre sola. */
export function ValeDeMaterial({
  ruta,
  paciente,
  disparador,
  abrirAlMontar,
  imprimirAlAbrir,
  alImprimir,
}: {
  /** `rutaDelVale(destino)`. */
  ruta: string;
  paciente: string;
  /** El botón que la abre: «Imprimir solicitud» en todas las pantallas. */
  disparador?: ReactNode;
  /** Sin botón: se abre al montarse. */
  abrirAlMontar?: boolean;
  /** Y con ella lista, abre la impresión (en computadora). */
  imprimirAlAbrir?: boolean;
  /** Salió: se compartió o se abrió el diálogo de impresión. */
  alImprimir?: () => void;
}) {
  return (
    <HojaImprimirPDF
      ruta={ruta}
      titulo="Solicitud de material"
      descripcion={`${paciente}. Una por paciente, con sus opciones en orden.`}
      orientacion="vertical"
      sujeto="El documento"
      tituloVista="Solicitud de material"
      archivo="vale-material.pdf"
      errorGenerico="No se pudo generar la solicitud. Vuelve a intentarlo."
      disparador={disparador}
      abrirAlMontar={abrirAlMontar}
      imprimirAlAbrir={imprimirAlAbrir}
      alImprimir={alImprimir}
    />
  );
}
