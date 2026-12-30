"use client";

import { useZona } from "@/componentes/ui";
import { edicionRequisitos } from "@/lib/dominio/quirofano/mesa/configuracion";
import type { ProtocoloMesa, RefCirugia } from "@/lib/dominio/quirofano/mesa/tipos";
import { useMesaOpcional } from "./contexto";
import { RequisitosCirugia } from "./requisitos/RequisitosCirugia";

/**
 * Los requisitos (P5) en la ficha y en el detalle de la cola: qué puede palomear quien mira lo decide
 * `edicionRequisitos` (el protocolo, el servicio dueño en pendientes sin Piso; la donación, el dueño o
 * el moderador). Fuera de la mesa, o en fecha pasada, solo se leen. Al guardar, la mesa se vuelve a
 * leer para que la cola, el chip y la ficha queden al día.
 */
export function RanuraRequisitos({
  cirugia,
  servicioHospitalId,
  protocolo,
  version,
  compacto,
  soloLectura = false,
  paciente = "",
  marca = "",
  propia,
  operacion,
  cie9,
}: {
  cirugia: RefCirugia;
  servicioHospitalId: string;
  protocolo: ProtocoloMesa;
  version: number;
  compacto?: boolean;
  soloLectura?: boolean;
  /** Para «Ver pedido» de su material. */
  paciente?: string;
  marca?: string;
  /** Es del servicio de quien mira. En la mesa se sabe solo. */
  propia?: boolean;
  /** Su operación, para pedir en la mesa el material que falte. */
  operacion?: string;
  cie9?: string | null;
}) {
  const m = useMesaOpcional();
  const zona = useZona();
  const edicion =
    m && !soloLectura ? edicionRequisitos(m.lectura, servicioHospitalId, protocolo) : undefined;
  const suya = propia ?? (!!m && m.lectura.miServicioHospitalId === servicioHospitalId);
  return (
    <RequisitosCirugia
      cirugia={cirugia}
      protocolo={protocolo}
      version={version}
      compacto={compacto}
      edicion={edicion}
      propia={
        suya
          ? {
              paciente,
              marca: marca || (m?.lectura.generadoEn ?? ""),
              pedir:
                m && !soloLectura ? { operacion, cie9, alCambiar: () => m.refrescar() } : undefined,
            }
          : undefined
      }
      zona={zona}
      alCambiar={m ? () => m.refrescar() : undefined}
    />
  );
}
