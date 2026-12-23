"use client";

import type { ReactNode } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";

/** El vale de un pedido: su vista previa y un botón para imprimirlo. */
export function ValeDeMaterial({
  ruta,
  paciente,
  disparador,
  abrirAlMontar,
  alImprimir,
}: {
  /** `rutaDelVale(destino)`. */
  ruta: string;
  paciente: string;
  disparador?: ReactNode;
  abrirAlMontar?: boolean;
  /** Salió: se compartió o se abrió el diálogo de impresión. */
  alImprimir?: () => void;
}) {
  return (
    <HojaImprimirPDF
      ruta={ruta}
      titulo="Vale de material"
      descripcion={`${paciente}. Uno por paciente, con sus opciones en orden.`}
      orientacion="vertical"
      sujeto="El vale"
      tituloVista="Vale de material"
      archivo="vale-material.pdf"
      errorGenerico="No se pudo generar el vale. Vuelve a intentarlo."
      disparador={disparador}
      abrirAlMontar={abrirAlMontar}
      alImprimir={alImprimir}
    />
  );
}
