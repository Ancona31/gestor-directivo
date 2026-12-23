"use client";

import { useId, type ReactNode } from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";
import { useDialogo } from "./useDialogo";
import { cancelPropio } from "./cancelar-dialogo";

export interface AccionHoja {
  etiqueta: string;
  icono?: NombreIcono;
  destructiva?: boolean;
  alElegir: () => void;
}

export interface PropsHojaAcciones {
  abierto: boolean;
  alCerrar: () => void;
  titulo?: ReactNode;
  mensaje?: ReactNode;
  acciones: AccionHoja[];
  textoCancelar?: string;
}

/**
 * Hoja de acciones de iOS: en el teléfono, opciones agrupadas abajo y
 * "Cancelar" aparte; en tableta y escritorio, tarjeta centrada.
 */
export function HojaAcciones({
  abierto,
  alCerrar,
  titulo,
  mensaje,
  acciones,
  textoCancelar = "Cancelar",
}: PropsHojaAcciones) {
  const { ref, alTeclear } = useDialogo(abierto);
  const idTitulo = useId();
  const boton =
    "relative flex min-h-[3.5rem] w-full items-center justify-center gap-2 px-4 text-[1.25rem] active:bg-resaltado focus-visible:-outline-offset-3 sm:min-h-toque sm:justify-start sm:text-cuerpo";
  return (
    <dialog
      ref={ref}
      data-retrae
      aria-labelledby={titulo ? idTitulo : undefined}
      aria-label={titulo ? undefined : "Acciones"}
      onCancel={(e) => {
        if (!cancelPropio(e)) return;
        e.preventDefault();
        alCerrar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) alCerrar();
      }}
      onKeyDown={alTeclear}
      className={clases(
        "m-0 mt-auto w-full max-w-none bg-transparent p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-texto",
        "con-velo open:backdrop:animate-fundir",
        "[&[open]:not([data-cerrando])]:animate-hoja-subir [&[data-cerrando]]:animate-hoja-bajar",
        "sm:m-auto sm:w-80 sm:p-0 sm:[&[open]:not([data-cerrando])]:animate-modal-aparecer sm:[&[data-cerrando]]:animate-modal-desaparecer",
      )}
    >
      <div className="material-grueso esquina-continua overflow-hidden rounded-[1.25rem] sm:rounded-xl sm:shadow-modal">
        {titulo || mensaje ? (
          <div className="flex flex-col items-center gap-0.5 border-b border-separador px-4 py-3.5 text-center">
            {titulo ? (
              <h2 id={idTitulo} className="text-pie font-semibold text-texto-secundario">
                {titulo}
              </h2>
            ) : null}
            {mensaje ? <p className="text-pie text-texto-secundario">{mensaje}</p> : null}
          </div>
        ) : null}
        <ul role="list" className="list-none pl-0">
          {acciones.map((a) => (
            <li key={a.etiqueta} className="border-b border-separador last:border-b-0">
              <button
                type="button"
                onClick={a.alElegir}
                className={clases(boton, a.destructiva ? "text-rojo-texto" : "text-acento")}
              >
                {a.icono ? (
                  <Icono nombre={a.icono} tamano={20} className="hidden sm:block" />
                ) : null}
                {a.etiqueta}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <button
        type="button"
        onClick={alCerrar}
        className={clases(
          boton,
          "esquina-continua mt-2 rounded-[1.25rem] bg-superficie-elevada font-semibold text-acento sm:justify-center sm:rounded-xl sm:shadow-modal",
        )}
      >
        {textoCancelar}
      </button>
    </dialog>
  );
}
