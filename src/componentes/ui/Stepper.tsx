"use client";

import { useState } from "react";
import { clases } from "./clases";
import { Icono } from "./Icono";

export interface PropsStepper {
  /** Qué se ajusta, para los botones accesibles ("Hemoglobina mínima"). */
  etiqueta: string;
  valor?: number;
  valorInicial?: number;
  minimo?: number;
  maximo?: number;
  paso?: number;
  alCambiar?: (valor: number) => void;
  /** Muestra el valor junto al stepper ("10 g/dL"). */
  formato?: (valor: number) => string;
  mostrarValor?: boolean;
  className?: string;
}

/** Stepper de iOS: cápsula gris con − y +, y el valor a la izquierda. */
export function Stepper({
  etiqueta,
  valor,
  valorInicial = 0,
  minimo = -Infinity,
  maximo = Infinity,
  paso = 1,
  alCambiar,
  formato = (v) => String(v),
  mostrarValor = true,
  className,
}: PropsStepper) {
  const [interno, setInterno] = useState(valorInicial);
  const actual = valor ?? interno;
  const cambiar = (delta: number) => {
    const nuevo = Math.min(maximo, Math.max(minimo, Math.round((actual + delta) * 1000) / 1000));
    if (valor === undefined) setInterno(nuevo);
    alCambiar?.(nuevo);
  };
  const boton =
    "relative flex h-8 w-[47px] items-center justify-center text-texto transition-opacity duration-(--duracion-instante) active:opacity-40 disabled:opacity-30 after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-foco focus-visible:-outline-offset-2";
  return (
    <div
      role="group"
      aria-label={etiqueta}
      className={clases("flex items-center gap-3", className)}
    >
      {mostrarValor ? (
        <output
          aria-live="polite"
          className="min-w-[3ch] text-right text-cuerpo text-texto-secundario tabular-nums"
        >
          {formato(actual)}
        </output>
      ) : null}
      <div className="flex items-center rounded-full bg-relleno">
        <button
          type="button"
          className={clases(boton, "rounded-l-full")}
          onClick={() => cambiar(-paso)}
          disabled={actual <= minimo}
          aria-label={`Disminuir ${etiqueta}`}
        >
          <Icono nombre="menos" tamano={18} grosor={2.4} />
        </button>
        <span aria-hidden="true" className="h-[18px] w-px bg-separador" />
        <button
          type="button"
          className={clases(boton, "rounded-r-full")}
          onClick={() => cambiar(paso)}
          disabled={actual >= maximo}
          aria-label={`Aumentar ${etiqueta}`}
        >
          <Icono nombre="mas" tamano={18} grosor={2.4} />
        </button>
      </div>
    </div>
  );
}
