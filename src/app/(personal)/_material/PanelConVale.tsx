"use client";

import { useState } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { PanelPedirMaterial, rutaDelVale } from "@/componentes/material";
import type { DestinoMaterial } from "@/lib/datos/material/pedido";
import type { PedidoMaterial } from "@/lib/material/pedido";
import { pedirMaterial } from "./acciones";
import { fuentesDePedir } from "./fuentes";

/** De quién es el pedido y su operación (los sistemas de esa operación salen primero). */
export interface ParaQuien {
  paciente: string;
  operacion?: string;
  diagnostico?: string;
  cie9?: string | null;
}

/** El panel de pedir sobre un pedido ya leído; al pedir se cierra y abre el vale. */
export function PanelConVale({
  destino,
  pedido,
  abierto,
  alCerrar,
  alPedir,
  paciente,
  operacion = "",
  diagnostico = "",
  cie9 = null,
}: ParaQuien & {
  destino: DestinoMaterial;
  pedido: PedidoMaterial;
  abierto: boolean;
  alCerrar: () => void;
  /** Ya se pidió (o se cambió). */
  alPedir: () => void;
}) {
  const [imprimir, setImprimir] = useState(0);
  return (
    <>
      <PanelPedirMaterial
        abierto={abierto}
        alCerrar={alCerrar}
        descripcion={[paciente, operacion].filter(Boolean).join(" · ")}
        cie9={cie9}
        contexto={`${diagnostico} ${operacion}`}
        dia={pedido.dia}
        pedido={pedido.solicitudId ? pedido : null}
        fuentes={fuentesDePedir(pedido.esJefe)}
        alGuardar={(carga, version, clave) => pedirMaterial(destino, carga, version, clave)}
        alGuardado={() => {
          alCerrar();
          setImprimir((n) => n + 1);
          alPedir();
        }}
      />
      {imprimir ? (
        <HojaImprimirPDF
          key={imprimir}
          abrirAlMontar
          ruta={rutaDelVale(destino)}
          titulo="Vale de material"
          descripcion={`${paciente}. Uno por paciente, con sus opciones en orden.`}
          orientacion="vertical"
          sujeto="El vale"
          tituloVista="Vale de material"
          archivo="vale-material.pdf"
          errorGenerico="No se pudo generar el vale. Vuelve a intentarlo."
        />
      ) : null}
    </>
  );
}
