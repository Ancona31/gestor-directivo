"use client";

import { Boton } from "@/componentes/ui";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { fechaEnPalabras, rutaDelImpreso } from "@/lib/dominio/historial-censos";

/**
 * «Imprimir» de una copia del historial de censos (0680): la misma hoja del censo impreso, con los
 * datos de ese día, en la vista previa de siempre (`HojaImprimirPDF`). En Mac y PC abre el diálogo
 * de impresión (de ahí, «Guardar como PDF»); en el teléfono y el iPad, la hoja de compartir.
 */
export function ImprimirCopia({ fecha }: { fecha: string }) {
  const dia = fechaEnPalabras(fecha);
  return (
    <HojaImprimirPDF
      ruta={rutaDelImpreso(fecha)}
      titulo={`Censo del ${dia}`}
      tituloVista={`Vista previa del censo del ${dia}`}
      sujeto="El censo"
      descripcion="La hoja del censo impreso con los datos de ese día, marcada como copia de solo lectura. Para guardarla como PDF, elige «Guardar como PDF» en el diálogo de impresión o compártela desde el teléfono."
      orientacion="horizontal"
      archivo={`censo-${fecha}-copia.pdf`}
      errorGenerico="No se pudo generar el censo."
      ppp={300}
      maxLado={4400}
      datosBoton={{ "data-imprimir-copia-modal": "" }}
      datosVista={{ "data-vista-previa-copia": "" }}
      disparador={
        <Boton variante="relleno" icono="imprimir" ancho="movil" data-imprimir-copia="">
          Imprimir
        </Boton>
      }
    />
  );
}
