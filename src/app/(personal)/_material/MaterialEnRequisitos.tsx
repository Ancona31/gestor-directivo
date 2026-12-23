"use client";

import { useState, type ReactNode } from "react";
import { RequisitoMaterial, VerPedido } from "@/componentes/material";
import type { DestinoMaterial } from "@/lib/datos/material/pedido";
import { usePedido } from "./MaterialDeFicha";

/**
 * «Material» entre los requisitos de una cirugía propia en la mesa, leído de su pedido, con «Ver
 * pedido». Mientras llega, o si no se pudo leer, el renglón de siempre (`respaldo`).
 */
export function MaterialEnRequisitos({
  destino,
  paciente,
  marca,
  respaldo,
  children,
}: {
  destino: DestinoMaterial;
  paciente: string;
  marca: string;
  respaldo: ReactNode;
  /** La ayuda del renglón. */
  children?: ReactNode;
}) {
  const { pedido } = usePedido(destino, marca);
  const [viendo, setViendo] = useState(false);
  if (!pedido) return respaldo;
  return (
    <RequisitoMaterial
      estado={pedido.estado}
      opcion={pedido.opcionConfirmada}
      nombre={pedido.opciones.find((o) => o.orden === pedido.opcionConfirmada)?.nombre}
    >
      {pedido.opciones.length ? (
        <>
          <button type="button" className="mto-plano" onClick={() => setViendo(true)}>
            Ver pedido
          </button>
          <VerPedido
            abierto={viendo}
            alCerrar={() => setViendo(false)}
            pedido={pedido}
            paciente={paciente}
          />
        </>
      ) : null}
      {children}
    </RequisitoMaterial>
  );
}
