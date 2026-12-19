"use client";

import type { ProtocoloMesa, RefCirugia } from "@/lib/dominio/quirofano/mesa/tipos";
import { RequisitosCirugia, type PropsRequisitosCirugia } from "./requisitos/RequisitosCirugia";

/**
 * El hueco de los requisitos (P5) en la ficha y en el detalle de la cola. El contrato de P0 llama
 * `ref` a la cirugía; React 19 lo pasa como una prop más, pero el lint de React lo confunde con una
 * referencia del DOM si se escribe en el JSX: aquí se arma el objeto y se pasa extendido.
 */
export function RanuraRequisitos({
  cirugia,
  protocolo,
  version,
  compacto,
}: {
  cirugia: RefCirugia;
  protocolo: ProtocoloMesa;
  version: number;
  compacto?: boolean;
}) {
  const props: PropsRequisitosCirugia = { ref: cirugia, protocolo, version, compacto };
  return <RequisitosCirugia {...props} />;
}
