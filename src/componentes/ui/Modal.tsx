"use client";

import type { ReactNode } from "react";
import { Hoja } from "./Hoja";

export interface PropsModal {
  abierto: boolean;
  /** Se llama al pulsar Escape, tocar el velo, arrastrar hacia abajo o el botón de cerrar. */
  alCerrar: () => void;
  titulo: ReactNode;
  descripcion?: ReactNode;
  children?: ReactNode;
  /** Botones al pie. En móvil quedan apilados a todo lo ancho. */
  acciones?: ReactNode;
  /** Ancho máximo en escritorio. "chico" abre a media altura en el teléfono. */
  tamano?: "chico" | "mediano" | "grande";
  /** Si es false, tocar el velo o arrastrar no cierra (formularios largos). */
  cerrarConVelo?: boolean;
}

/**
 * API de la primera vuelta, ahora sobre Hoja: hoja inferior arrastrable en el
 * teléfono y ventana centrada en tableta y escritorio. Para confirmar algo
 * destructivo usa Alerta; para varias acciones, HojaAcciones.
 */
export function Modal({
  abierto,
  alCerrar,
  titulo,
  descripcion,
  children,
  acciones,
  tamano = "mediano",
  cerrarConVelo = true,
}: PropsModal) {
  return (
    <Hoja
      abierto={abierto}
      alCerrar={alCerrar}
      titulo={titulo}
      descripcion={descripcion}
      acciones={acciones}
      tamano={tamano}
      detentes={tamano === "chico" ? ["media", "completa"] : ["completa"]}
      cerrarConGesto={cerrarConVelo}
      estiloTitulo="grande"
    >
      {children}
    </Hoja>
  );
}
