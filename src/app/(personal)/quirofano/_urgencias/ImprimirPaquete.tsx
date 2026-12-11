"use client";

import type { ReactNode } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";

/**
 * El PDF del paquete de una urgencia, por la ruta de todos los impresos de Quirófano
 * (`api/quirofano/pdf`, `no-store`): la sesión decide si es del servicio (lo exige la base).
 */
export const rutaPaqueteUrgencia = (cirugiaId: string) =>
  `/api/quirofano/pdf?tipo=paquete_urgencia&cirugia=${encodeURIComponent(cirugiaId)}`;

/**
 * «Imprimir paquete de urgencia» (quirofano-dia.md §2): un toque abre la vista previa del PDF real
 * y un solo botón «Imprimir» (diálogo de impresión en Mac y PC, hoja de compartir en el teléfono y
 * el iPad). Tres hojas con sangre (solicitud con QR, laboratorios y banco de sangre, que hace el
 * cruce) y dos sin sangre.
 */
export function ImprimirPaquete({
  cirugiaId,
  folio,
  conSangre,
  disparador,
}: {
  cirugiaId: string;
  folio: string;
  conSangre: boolean;
  disparador: ReactNode;
}) {
  return (
    <HojaImprimirPDF
      ruta={rutaPaqueteUrgencia(cirugiaId)}
      titulo="Paquete de urgencia"
      tituloVista="Vista previa del paquete de urgencia"
      sujeto="El paquete"
      descripcion={
        conSangre
          ? "Tres hojas, una por página: solicitud quirúrgica con QR, laboratorios y banco de sangre (ahí mismo se hace el cruce)."
          : "Dos hojas, una por página: solicitud quirúrgica con QR y laboratorios. No requiere sangre."
      }
      orientacion="vertical"
      archivo={`paquete-urgencia-${folio}.pdf`}
      errorGenerico="No se pudo generar el paquete."
      datosBoton={{ "data-imprimir-paquete-modal": "" }}
      datosVista={{ "data-vista-previa-paquete": "" }}
      disparador={disparador}
    />
  );
}
