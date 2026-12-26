"use client";

import { ChoqueDeGuardado } from "@/componentes/ui";
import type { ChoqueEscrito } from "@/lib/material/pedido";

/** La tarjeta de choque de Material: el pedido, la marca a mano, el material usado y los precios del Excel. */
export function ChoqueDeMaterial({
  escrito,
  abierto,
  descripcion,
  guardando,
  alPoner,
  alJuntar,
  alCerrar,
}: {
  /** Se conserva mientras la tarjeta sale. */
  escrito: ChoqueEscrito | null;
  abierto: boolean;
  descripcion: string;
  guardando: boolean;
  alPoner: () => void;
  alJuntar?: (texto: string) => void;
  /** Se queda lo que ya está. */
  alCerrar: () => void;
}) {
  if (!escrito) return null;
  const { junto } = escrito;
  return (
    <ChoqueDeGuardado
      modo="elegir"
      choque={abierto ? escrito.choque : null}
      titulo={escrito.titulo}
      descripcion={descripcion}
      tuyo={escrito.tuyo}
      textoDejar={escrito.textoDejar}
      textoPoner={escrito.textoPoner}
      guardando={guardando}
      alPoner={alPoner}
      alJuntar={junto !== null && alJuntar ? () => alJuntar(junto) : undefined}
      alCerrar={() => {
        if (!guardando) alCerrar();
      }}
    />
  );
}
