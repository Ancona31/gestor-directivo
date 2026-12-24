"use client";

import { useState, type ReactNode } from "react";
import { RequisitoMaterial, VerPedido } from "@/componentes/material";
import { Boton } from "@/componentes/ui";
import type { DestinoMaterial } from "@/lib/datos/material/pedido";
import { usePedido } from "./MaterialDeFicha";
import { PanelConVale, type ParaQuien } from "./PanelConVale";

/** Pedirlo ahí mismo, si quien mira es de la jefatura: su operación y qué hacer después. */
export interface PedirEnRequisitos extends Omit<ParaQuien, "paciente"> {
  alCambiar: () => void;
}

/**
 * «Material» entre los requisitos de una cirugía propia en la mesa, leído de su pedido, con «Ver
 * pedido». Mientras llega, o si no se pudo leer, el renglón de siempre (`respaldo`).
 */
export function MaterialEnRequisitos({
  destino,
  paciente,
  marca,
  respaldo,
  pedir,
  children,
}: {
  destino: DestinoMaterial;
  paciente: string;
  marca: string;
  respaldo: ReactNode;
  /** Sin esto solo se lee. */
  pedir?: PedirEnRequisitos;
  /** La ayuda del renglón (con «Elegir material» no cabe en el teléfono, y sobra). */
  children?: ReactNode;
}) {
  const { pedido, releer } = usePedido(destino, marca);
  const [viendo, setViendo] = useState(false);
  const [pidiendo, setPidiendo] = useState(false);
  if (!pedido) return respaldo;
  const { alCambiar, ...operacion } = pedir ?? {};
  const puedePedir =
    alCambiar && pedido.esJefe && pedido.puedeCambiar && pedido.opciones.length === 0;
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
      {puedePedir ? (
        <Boton
          variante={pedido.estado === "no_requiere" ? "gris" : "tintado"}
          tamano="compacto"
          onClick={() => setPidiendo(true)}
        >
          Elegir material
        </Boton>
      ) : null}
      {alCambiar && pedido.esJefe ? (
        <PanelConVale
          {...operacion}
          paciente={paciente}
          destino={destino}
          pedido={pedido}
          abierto={pidiendo}
          alCerrar={() => setPidiendo(false)}
          alPedir={() => {
            releer();
            alCambiar();
          }}
          alFallar={releer}
          releePantalla={false}
        />
      ) : null}
      {puedePedir ? null : children}
    </RequisitoMaterial>
  );
}
