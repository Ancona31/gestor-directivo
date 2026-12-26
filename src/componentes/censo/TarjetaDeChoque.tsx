"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { ChoqueDeGuardado } from "@/componentes/ui";
import { escribirDatoDeCama } from "@/lib/dominio/censo";
import type { Choque } from "@/lib/dominio/guardado";

/** Lo que se pregunta cuando otra persona cambió antes lo mismo (1431), sobre la tarjeta común de Base. */
export interface PreguntaDeChoque {
  choque: Choque;
  /** Nombre del paciente. */
  paciente: string;
  /** La del hospital, para la hora. La da quien pregunta: la barra «Sigue» se pinta fuera de `ProveedorReloj`. */
  zona: string | null;
  /** Lo que se quería guardar, ya escrito. */
  tuyo: string;
  /** Venía de «Deshacer»: no hay nada que elegir. */
  deshacer?: boolean;
  /** null: solo se enseña (el paciente ya egresó, o era un «Deshacer»). */
  elegir: {
    titulo: string;
    alAbrir?: string;
    textoDejar: string;
    textoPoner: string;
    /** Sin ella, «Dejar…» solo quita lo que no se guardó. */
    alDejar?: () => void;
    alPoner: () => void;
  } | null;
}

export function TarjetaDeChoque({
  pregunta,
  alCerrar,
  guardando = false,
}: {
  pregunta: PreguntaDeChoque | null;
  /** La X, «Entendido» y Escape: no se guarda nada. */
  alCerrar: () => void;
  guardando?: boolean;
}) {
  // La última se conserva mientras la tarjeta sale.
  const [ultima, setUltima] = useState(pregunta);
  if (pregunta && pregunta !== ultima) setUltima(pregunta);
  const p = pregunta ?? ultima;
  if (!p) return null;
  const comun = {
    choque: pregunta?.choque ?? null,
    alCerrar,
    descripcion: p.paciente,
    zona: p.zona,
    escribir: escribirDatoDeCama,
    tuyo: p.tuyo,
  };
  if (!p.elegir) return <ChoqueDeGuardado {...comun} modo={p.deshacer ? "deshacer" : "egreso"} />;
  return (
    <ChoqueDeGuardado
      {...comun}
      modo="elegir"
      titulo={p.elegir.titulo}
      alAbrir={p.elegir.alAbrir}
      textoDejar={p.elegir.textoDejar}
      textoPoner={p.elegir.textoPoner}
      alDejar={p.elegir.alDejar}
      alPoner={p.elegir.alPoner}
      guardando={guardando}
    />
  );
}

/** La tarjeta en una pantalla que guarda sin embudo (ficha, Resumen de piso). */
export function usePreguntaDeChoque(guardando = false): {
  preguntar: (p: PreguntaDeChoque | null) => void;
  tarjeta: ReactNode;
} {
  const [pregunta, setPregunta] = useState<PreguntaDeChoque | null>(null);
  const cerrar = useCallback(() => setPregunta(null), []);
  return useMemo(
    () => ({
      preguntar: setPregunta,
      tarjeta: <TarjetaDeChoque pregunta={pregunta} alCerrar={cerrar} guardando={guardando} />,
    }),
    [pregunta, cerrar, guardando],
  );
}
