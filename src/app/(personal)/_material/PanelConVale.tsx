"use client";

import { useState, type ReactNode } from "react";
import { PanelPedirMaterial, rutaDelVale, ValeDeMaterial } from "@/componentes/material";
import type { DestinoMaterial } from "@/lib/datos/material/pedido";
import type { PedidoMaterial } from "@/lib/material/pedido";
import { marcarValeImpreso, pedirMaterial } from "./acciones";
import { fuentesDePedir } from "./fuentes";

/** De quién es el pedido y su operación (los sistemas de esa operación salen primero). */
export interface ParaQuien {
  paciente: string;
  operacion?: string;
  diagnostico?: string;
  cie9?: string | null;
  /** Una acción secundaria en el pie del panel de pedir. Por omisión, nada. */
  accionExtra?: ReactNode;
}

/** El panel de pedir sobre un pedido ya leído; al pedir se cierra y abre el vale. */
export function PanelConVale({
  destino,
  pedido,
  abierto,
  alCerrar,
  alPedir,
  alImprimir,
  paciente,
  operacion = "",
  diagnostico = "",
  cie9 = null,
  accionExtra,
}: ParaQuien & {
  destino: DestinoMaterial;
  pedido: PedidoMaterial;
  abierto: boolean;
  alCerrar: () => void;
  /** Ya se pidió (o se cambió). */
  alPedir: () => void;
  /** El vale salió a imprimir (ya quedó registrado). */
  alImprimir?: () => void;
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
        pedido={pedido}
        accionExtra={accionExtra}
        fuentes={fuentesDePedir(pedido.esJefe)}
        alGuardar={(carga, version, clave) => pedirMaterial(destino, carga, version, clave)}
        alGuardado={() => {
          alCerrar();
          setImprimir((n) => n + 1);
          alPedir();
        }}
      />
      {imprimir ? (
        <ValeDeMaterial
          key={imprimir}
          abrirAlMontar
          ruta={rutaDelVale(destino)}
          paciente={paciente}
          alImprimir={() => {
            void marcarValeImpreso(destino).catch(() => undefined);
            alImprimir?.();
          }}
        />
      ) : null}
    </>
  );
}
