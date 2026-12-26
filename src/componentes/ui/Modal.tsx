"use client";

import { useId, type ReactNode } from "react";
import { Icono } from "./Icono";
import { TarjetaModal } from "./TarjetaModal";

export interface PropsModal {
  abierto: boolean;
  /** Se llama al pulsar Escape, tocar el velo, arrastrar hacia abajo o el botón de cerrar. */
  alCerrar: () => void;
  titulo: ReactNode;
  descripcion?: ReactNode;
  children?: ReactNode;
  /** Botones al pie, apilados a todo lo ancho (como la maqueta). */
  acciones?: ReactNode;
  /** Ancho máximo: chico 400 · medio 460 · mediano 540 · grande 720 px. */
  tamano?: "chico" | "medio" | "mediano" | "grande";
  /** Si es false, tocar el velo o arrastrar no cierra (formularios largos). */
  cerrarConVelo?: boolean;
}

const anchos = { chico: 400, medio: 460, mediano: 540, grande: 720 } as const;

/**
 * Modal de la app: tarjeta centrada que crece y se materializa (2C) sobre el
 * fondo oscurecido y desenfocado (3B), en teléfono, tableta y escritorio.
 * Para confirmar algo destructivo usa Alerta; para varias acciones, HojaAcciones;
 * la hoja inferior con detentes (Hoja) sigue disponible pero ya no es el patrón
 * por omisión.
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
  const idTitulo = useId();
  const idDescripcion = useId();
  return (
    <TarjetaModal
      abierto={abierto}
      alCerrar={alCerrar}
      aria-labelledby={idTitulo}
      aria-describedby={descripcion ? idDescripcion : undefined}
      cerrarConGesto={cerrarConVelo}
      ancho={anchos[tamano]}
    >
      <header className="flex shrink-0 cursor-grab touch-none items-start gap-2.5 px-5 pt-4 pb-2.5 select-none active:cursor-grabbing">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-1.5">
          <h2 id={idTitulo} className="text-titulo-3 text-texto">
            {titulo}
          </h2>
          {descripcion ? (
            <p id={idDescripcion} className="text-subencabezado text-texto-secundario">
              {descripcion}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={alCerrar}
          aria-label="Cerrar"
          className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex size-10 shrink-0 items-center justify-center rounded-full text-texto after:absolute after:-inset-0.5 after:content-['']"
        >
          <Icono nombre="cruz" tamano={18} grosor={2.3} />
        </button>
      </header>
      {children ? (
        <div
          data-desplazable
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-1"
        >
          {children}
        </div>
      ) : null}
      {acciones ? (
        <div className="flex shrink-0 flex-col gap-2.5 px-4 pt-3.5 pb-4 [&>*]:w-full">
          {acciones}
        </div>
      ) : (
        <div className="h-4 shrink-0" />
      )}
    </TarjetaModal>
  );
}
