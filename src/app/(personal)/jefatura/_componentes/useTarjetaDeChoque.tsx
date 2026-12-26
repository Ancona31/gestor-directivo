"use client";

import { useState, type ReactNode } from "react";
import { ChoqueDeGuardado } from "@/componentes/ui";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import type { Choque } from "@/lib/dominio/guardado";

type Escribir = (dato: string, valor: unknown) => string;

/** Lo que dice la tarjeta en cada pantalla; lo demás lo pone `ChoqueDeGuardado`. */
export type TarjetaDeChoque =
  | {
      modo: "elegir";
      titulo: string;
      descripcion: string;
      escribir: Escribir;
      tuyo: string;
      alAbrir?: string;
      textoDejar: string;
      textoPoner: string;
      alPoner: () => void;
    }
  | {
      modo: "deshacer";
      descripcion: string;
      escribir: Escribir;
      tuyo: string;
      cuandoTuyo: string;
    };

/** La tarjeta de choque de una pantalla: `abrir` la enseña y `tarjeta` se pinta una sola vez. */
export function useTarjetaDeChoque(alCerrar?: () => void): {
  abrir: (choque: Choque, tarjeta: TarjetaDeChoque) => void;
  tarjeta: ReactNode;
} {
  const [choque, setChoque] = useState<Choque | null>(null);
  // Se conserva al cerrar, mientras la tarjeta sale.
  const [t, setT] = useState<TarjetaDeChoque | null>(null);
  const cerrar = () => {
    setChoque(null);
    alCerrar?.();
  };
  const comun = { choque, alCerrar: cerrar, zona: ZONA_HORARIA };
  return {
    abrir: (c, nueva) => {
      setT(nueva);
      setChoque(c);
    },
    tarjeta: !t ? null : t.modo === "deshacer" ? (
      <ChoqueDeGuardado {...comun} {...t} />
    ) : (
      <ChoqueDeGuardado
        {...comun}
        {...t}
        alPoner={() => {
          cerrar();
          t.alPoner();
        }}
      />
    ),
  };
}
