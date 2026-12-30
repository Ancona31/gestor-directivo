"use client";

import type { ReactNode } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { rutaComprobante } from "@/lib/dominio/quirofano/comprobante";

/** «Imprimir comprobante»: el papel que se lleva el paciente al solicitarse su cirugía (1491). */
export function ImprimirComprobante({
  solicitudId,
  disparador,
}: {
  solicitudId: string;
  disparador: ReactNode;
}) {
  return (
    <HojaImprimirPDF
      ruta={rutaComprobante(solicitudId)}
      titulo="Comprobante del paciente"
      tituloVista="Vista previa del comprobante"
      sujeto="El comprobante"
      descripcion="Media carta. Entrégaselo al paciente: si trae código, con él revisa si ya tiene fecha tentativa."
      orientacion="horizontal"
      archivo="comprobante-de-cirugia.pdf"
      errorGenerico="No se pudo generar el comprobante."
      datosBoton={{ "data-imprimir-comprobante-modal": "" }}
      datosVista={{ "data-vista-previa-comprobante": "" }}
      disparador={disparador}
    />
  );
}
