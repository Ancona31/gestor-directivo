"use client";

import { ChoqueDeGuardado, useZona } from "@/componentes/ui";
import type { ChoqueEscrito } from "@/lib/material/pedido";

/** La tarjeta de choque de Material: el pedido, la marca a mano, el material usado y los precios del Excel. */
export function ChoqueDeMaterial({
  escrito,
  abierto,
  descripcion,
  guardando,
  alPoner,
  alJuntar,
  alDejar,
  alCerrar,
}: {
  /** Se conserva mientras la tarjeta sale. */
  escrito: ChoqueEscrito | null;
  abierto: boolean;
  descripcion: string;
  guardando: boolean;
  alPoner: () => void;
  alJuntar?: (texto: string) => void;
  /** Se queda lo que ya está: suelta lo que chocó y cierra. */
  alDejar: () => void;
  /** La X, Escape o tocar afuera: solo cierra. Lo escrito y lo visto siguen: guardar otra vez vuelve a chocar. */
  alCerrar: () => void;
}) {
  const zona = useZona();
  if (!escrito) return null;
  const { junto } = escrito;
  return (
    <ChoqueDeGuardado
      modo="elegir"
      zona={zona}
      choque={abierto ? escrito.choque : null}
      titulo={escrito.titulo}
      descripcion={descripcion}
      tuyo={escrito.tuyo}
      textoDejar={escrito.textoDejar}
      textoPoner={escrito.textoPoner}
      // Al soltar lo que chocó se relee lo de ahora: eso no es «Guardando…» en la tarjeta que sale.
      guardando={guardando && abierto}
      alPoner={alPoner}
      alJuntar={junto !== null && alJuntar ? () => alJuntar(junto) : undefined}
      alDejar={alDejar}
      alCerrar={() => {
        if (!guardando) alCerrar();
      }}
    />
  );
}
