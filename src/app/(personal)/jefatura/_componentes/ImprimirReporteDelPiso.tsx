"use client";

import { Icono } from "@/componentes/ui";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";

/** El PDF del reporte del piso: la sesión (jefe o suplente, lo exige la base) decide el servicio. */
export const RUTA_REPORTE_DEL_PISO = "/api/reporte-del-piso/impreso";

/**
 * «Imprimir reporte del piso» del bloque Piso del tablero (Ángel, 5 dic): la hoja para la gestión
 * de camas y las juntas de gobierno. Un toque abre la vista previa del PDF que arma el servidor y
 * un solo botón «Imprimir» (`HojaImprimirPDF`: diálogo de impresión en Mac y PC, hoja de compartir
 * en el teléfono y el iPad). Sin opciones: es una sola hoja carta vertical.
 */
export function ImprimirReporteDelPiso() {
  return (
    <HojaImprimirPDF
      ruta={RUTA_REPORTE_DEL_PISO}
      titulo="Reporte del piso"
      tituloVista="Vista previa del reporte del piso"
      sujeto="El reporte"
      descripcion="Una hoja carta vertical para la gestión de camas y las juntas de gobierno: las cifras del tablero con sus camas, sin nombres de pacientes ni de médicos."
      orientacion="vertical"
      archivo="reporte-del-piso.pdf"
      errorGenerico="No se pudo generar el reporte."
      datosBoton={{ "data-imprimir-reporte-modal": "" }}
      datosVista={{ "data-vista-previa-reporte": "" }}
      disparador={
        <button
          type="button"
          data-imprimir-reporte-piso=""
          className="boton-resorte inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-acento-suave px-4 text-[0.9375rem] font-semibold whitespace-nowrap text-acento md:min-h-[30px] md:w-auto md:px-3 md:text-[0.8125rem]"
        >
          <Icono nombre="imprimir" tamano={15} grosor={2.2} />
          Imprimir reporte del piso
        </button>
      }
    />
  );
}
