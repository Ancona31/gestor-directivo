"use client";

import { useId, type ReactNode } from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";
import { TarjetaModal } from "./TarjetaModal";

export interface AccionAlerta {
  etiqueta: string;
  /** cancelar: en negrita, a la izquierda/abajo · destructiva: roja · normal. */
  estilo?: "normal" | "cancelar" | "destructiva";
  alElegir: () => void;
}

export interface PropsAlerta {
  abierto: boolean;
  /** Escape o tocar fuera: equivale a la acción "cancelar" si existe. */
  alCerrar: () => void;
  titulo: ReactNode;
  mensaje?: ReactNode;
  acciones: AccionAlerta[];
  /** Ícono en círculo tintado arriba del título. */
  icono?: NombreIcono;
  tonoIcono?: "acento" | "rojo" | "naranja";
}

const tonosIcono = {
  acento: "bg-acento-suave text-acento",
  rojo: "bg-rojo-suave text-rojo-texto",
  naranja: "bg-naranja-suave text-naranja-texto",
} as const;

/**
 * Alerta centrada de iOS para confirmar algo destructivo o irreversible.
 * Entra como la tarjeta modal (crece y se materializa, 2C) sobre el velo 3B.
 * Material de vidrio de menú, título y mensaje centrados, botones separados por líneas
 * finas (lado a lado si son dos; apilados si son más).
 */
export function Alerta({
  abierto,
  alCerrar,
  titulo,
  mensaje,
  acciones,
  icono,
  tonoIcono = "acento",
}: PropsAlerta) {
  const idTitulo = useId();
  const idMensaje = useId();
  const enFila = acciones.length === 2;
  // En fila, cancelar va a la izquierda; apiladas, al final.
  const ordenadas = [...acciones].sort((a, b) => {
    const pa = a.estilo === "cancelar" ? (enFila ? -1 : 1) : 0;
    const pb = b.estilo === "cancelar" ? (enFila ? -1 : 1) : 0;
    return pa - pb;
  });
  return (
    <TarjetaModal
      abierto={abierto}
      alCerrar={alCerrar}
      role="alertdialog"
      aria-labelledby={idTitulo}
      aria-describedby={mensaje ? idMensaje : undefined}
      ancho={296}
      fondo="material-grueso"
      className="rounded-[1.75rem]"
    >
      <div className="flex flex-col items-center gap-1 px-5 pt-5 pb-4 text-center">
        {icono ? (
          <span
            className={clases(
              "mb-2 flex size-12 items-center justify-center rounded-full",
              tonosIcono[tonoIcono],
            )}
          >
            <Icono nombre={icono} tamano={26} grosor={2.1} />
          </span>
        ) : null}
        <h2 id={idTitulo} className="text-encabezado text-texto">
          {titulo}
        </h2>
        {mensaje ? (
          <p id={idMensaje} className="text-pie text-texto">
            {mensaje}
          </p>
        ) : null}
      </div>
      <div
        className={clases(
          "border-t border-separador",
          enFila ? "grid grid-cols-2" : "flex flex-col",
        )}
      >
        {ordenadas.map((a, i) => (
          <button
            key={a.etiqueta}
            type="button"
            autoFocus={a.estilo === "cancelar"}
            onClick={a.alElegir}
            className={clases(
              "min-h-toque px-3 text-cuerpo active:bg-resaltado focus-visible:-outline-offset-3",
              a.estilo === "destructiva" ? "text-rojo-texto" : "text-acento",
              a.estilo === "cancelar" && "font-semibold",
              enFila && i === 0 && "border-r border-separador",
              !enFila && i > 0 && "border-t border-separador",
            )}
          >
            {a.etiqueta}
          </button>
        ))}
      </div>
    </TarjetaModal>
  );
}
