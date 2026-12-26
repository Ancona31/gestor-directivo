"use client";

import { useState } from "react";
import { ChoqueDeGuardado } from "@/componentes/ui";
import type { Choque } from "@/lib/dominio/guardado";
import { textosDeChoque, type TextosDeChoque } from "@/lib/material/guardado";

/**
 * La tarjeta común (`ChoqueDeGuardado`) con los textos de proveedores y contratos. No pinta nada hasta el
 * primer choque: cada precio de un grupo tiene la suya.
 */
export function TarjetaDeChoque({
  choque,
  mio,
  visto,
  escribir,
  textos: cambios,
  descripcion,
  zona,
  guardando,
  alDejar,
  alPoner,
}: {
  choque: Choque | null;
  /** Lo que se quería guardar y lo que se vio al abrir, con los nombres de dato de la base. */
  mio: Readonly<Record<string, unknown>>;
  visto: Readonly<Record<string, unknown>>;
  escribir?: (dato: string, valor: unknown) => string;
  /** Para decirlo de otro modo (título o botones). */
  textos?: Partial<TextosDeChoque>;
  descripcion?: string;
  zona?: string | null;
  guardando?: boolean;
  /** Cerrar o «Dejar…»: gana lo que ya está. No guarda nada. */
  alDejar: () => void;
  alPoner: () => void;
}) {
  // Los del último choque se quedan mientras la tarjeta sale o vuelve a guardar.
  const [ultimo, setUltimo] = useState<{ choque: Choque; textos: TextosDeChoque } | null>(null);
  if (choque && choque !== ultimo?.choque)
    setUltimo({ choque, textos: { ...textosDeChoque(choque, mio, visto, escribir), ...cambios } });
  if (!ultimo) return null;
  return (
    <ChoqueDeGuardado
      choque={choque}
      modo="elegir"
      {...ultimo.textos}
      descripcion={descripcion}
      zona={zona}
      guardando={guardando}
      alCerrar={alDejar}
      alPoner={alPoner}
    />
  );
}
