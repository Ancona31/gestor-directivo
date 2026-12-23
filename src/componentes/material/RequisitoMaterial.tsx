import type { ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import type { EstadoPedido } from "@/lib/material/pedido";
import { InsigniaMaterial } from "./InsigniaMaterial";
// La fila es la de los demás requisitos de la mesa: mismas clases, mismo dibujo.
import "@/componentes/quirofano/mesa/requisitos/requisitos.css";

/**
 * «Material» entre los requisitos de una cirugía de la mesa. Se lee del pedido: aquí no se palomea ni
 * impide apartar. Va dentro de la `<ul>` de `RequisitosCirugia`.
 */
export function RequisitoMaterial({
  estado,
  opcion,
  nombre,
  children,
}: {
  estado: EstadoPedido;
  opcion?: number | null;
  nombre?: string | null;
  /** A la derecha: «Ver pedido», la ayuda. */
  children?: ReactNode;
}) {
  const tono = estado === "confirmado" ? "si" : estado === "no_requiere" ? "nose" : "aviso";
  return (
    <li className="rq-fila" data-requisito="material">
      <span className="rq-marca" data-tono={tono}>
        {tono === "si" ? <Icono nombre="cheque" tamano={14} grosor={2.8} /> : null}
        {tono === "nose" ? <Icono nombre="menos" tamano={14} grosor={2.6} /> : null}
      </span>
      <span className="rq-k">
        <b>Material</b>
        <span className="mt-0.5 flex">
          <InsigniaMaterial estado={estado} opcion={opcion} nombre={nombre} />
        </span>
      </span>
      {children}
    </li>
  );
}
