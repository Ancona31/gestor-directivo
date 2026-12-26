"use client";

import { useState } from "react";
import { ChoqueDeGuardado } from "@/componentes/ui";
import type { Choque } from "@/lib/dominio/guardado";
import { textosDeChoque, type TextosDeChoque } from "@/lib/material/guardado";

/**
 * La tarjeta común (`ChoqueDeGuardado`) con los textos de proveedores y contratos. No pinta nada hasta el
 * primer choque: cada precio de un grupo tiene la suya. Sin la zona del hospital dice solo «hace 2 min»: leerla
 * sería otro viaje al abrir.
 */
export function TarjetaDeChoque({
  choque,
  mio = {},
  visto = {},
  escribir,
  textos: cambios,
  descripcion,
  guardando,
  alCerrar,
  alDejar,
  alPoner,
}: {
  choque: Choque | null;
  /** Lo que se quería guardar y lo que se vio al abrir, con los nombres de dato de la base. */
  mio?: Readonly<Record<string, unknown>>;
  visto?: Readonly<Record<string, unknown>>;
  escribir?: (dato: string, valor: unknown) => string;
  /** Para decirlo de otro modo: título o botones, o todos según el choque. */
  textos?: Partial<TextosDeChoque> | ((choque: Choque) => TextosDeChoque);
  descripcion?: string;
  guardando?: boolean;
  /** La X, Escape o tocar afuera: solo cierra. Lo escrito y lo visto siguen: guardar otra vez vuelve a chocar. */
  alCerrar: () => void;
  /** «Dejar…»: gana lo que ya está. Suelta lo que chocó y cierra; no guarda nada. */
  alDejar: () => void;
  alPoner: () => void;
}) {
  // Los del último choque se quedan mientras la tarjeta sale o vuelve a guardar.
  const [ultimo, setUltimo] = useState<{
    choque: Choque;
    textos: TextosDeChoque;
    descripcion?: string;
  } | null>(null);
  if (choque && choque !== ultimo?.choque)
    setUltimo({
      choque,
      textos:
        typeof cambios === "function"
          ? cambios(choque)
          : { ...textosDeChoque(choque, mio, visto, escribir), ...cambios },
      descripcion,
    });
  if (!ultimo) return null;
  return (
    <ChoqueDeGuardado
      choque={choque}
      modo="elegir"
      {...ultimo.textos}
      descripcion={ultimo.descripcion}
      guardando={guardando}
      alCerrar={() => {
        if (!guardando) alCerrar();
      }}
      alDejar={alDejar}
      alPoner={alPoner}
    />
  );
}
