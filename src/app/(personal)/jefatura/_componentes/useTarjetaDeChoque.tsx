"use client";

import { useState, type ReactNode } from "react";
import { ChoqueDeGuardado, useZona } from "@/componentes/ui";
import { horaDe } from "@/lib/acceso/cuando";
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
      /** Solo en textos: «Guardar los dos». */
      alJuntar?: () => void;
      /** «Dejar…»: quita de la pantalla lo propio y enseña lo de ahora. Con la X, lo escrito se queda. */
      alDejar?: () => void;
    }
  | {
      modo: "deshacer";
      descripcion: string;
      escribir: Escribir;
      tuyo: string;
      /** Lo que dio `loPusisteALas` al guardar. */
      cuandoTuyo: string;
    };

/** El instante de «Lo pusiste a las 10:40», para «Deshacer»: se toma al guardar; lo escribe la tarjeta. */
export const loPusisteALas = () => new Date().toISOString();

/** La tarjeta de choque de una pantalla: `abrir` la enseña y `tarjeta` se pinta una sola vez. */
export function useTarjetaDeChoque(alCerrar?: () => void): {
  abrir: (choque: Choque, tarjeta: TarjetaDeChoque) => void;
  tarjeta: ReactNode;
} {
  const zona = useZona();
  const [choque, setChoque] = useState<Choque | null>(null);
  // Se conserva al cerrar, mientras la tarjeta sale.
  const [t, setT] = useState<TarjetaDeChoque | null>(null);
  const cerrar = () => {
    setChoque(null);
    alCerrar?.();
  };
  const comun = { choque, alCerrar: cerrar, zona };
  return {
    abrir: (c, nueva) => {
      setT(nueva);
      setChoque(c);
    },
    tarjeta: !t ? null : (
      // Puede ir dentro de otra tarjeta: arrastrarla o recorrerla con Tab no mueve la de atrás.
      <div
        className="contents"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Tab" && e.stopPropagation()}
      >
        {t.modo === "deshacer" ? (
          <ChoqueDeGuardado
            {...comun}
            {...t}
            cuandoTuyo={`Lo pusiste a las ${horaDe(t.cuandoTuyo, zona)}`}
          />
        ) : (
          <ChoqueDeGuardado
            {...comun}
            {...t}
            alDejar={() => {
              cerrar();
              t.alDejar?.();
            }}
            alPoner={() => {
              cerrar();
              t.alPoner();
            }}
            alJuntar={
              t.alJuntar &&
              (() => {
                cerrar();
                t.alJuntar?.();
              })
            }
          />
        )}
      </div>
    ),
  };
}
