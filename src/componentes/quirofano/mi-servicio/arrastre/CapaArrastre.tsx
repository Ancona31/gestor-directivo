"use client";

import type { Ref } from "react";

/**
 * La copia que sigue al ratón o al dedo al arrastrar (S1b): fija a la ventana y por encima de todo;
 * `useArrastreMs` la mueve con `transform` y escribe en su renglón de estado si cabe y a qué hora.
 */
export function CapaArrastre({
  ref,
  titulo,
  sub,
}: {
  ref: Ref<HTMLDivElement>;
  titulo: string;
  sub: string;
}) {
  return (
    <div ref={ref} className="ms-fantasma" hidden aria-hidden="true" data-ms-fantasma="">
      <b>{titulo}</b>
      <span>{sub}</span>
      <small data-ms-fantasma-estado="" />
    </div>
  );
}
