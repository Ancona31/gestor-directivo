"use client";

import { GrupoOpcionesEmbudo, OpcionEmbudo } from "@/componentes/ui";
import { ETIQUETA_LADO, type LadoDiagnostico } from "@/lib/dominio/censo";

const LETRA: Record<LadoDiagnostico, string> = {
  derecho: "D",
  izquierdo: "I",
  bilateral: "B",
  no_aplica: "–",
};

/** «¿De qué lado?»: las mismas opciones en el ingreso y al completar el que viene de quirófano. */
export function OpcionesLado({
  valor,
  alElegir,
}: {
  valor: LadoDiagnostico | null | undefined;
  alElegir: (lado: LadoDiagnostico) => void;
}) {
  return (
    <GrupoOpcionesEmbudo etiqueta="Lado">
      {(["derecho", "izquierdo", "bilateral", "no_aplica"] as const).map((l) => (
        <OpcionEmbudo
          key={l}
          id={`o-lado-${l}`}
          letra={LETRA[l]}
          titulo={ETIQUETA_LADO[l]}
          seleccionada={valor === l}
          onClick={() => alElegir(l)}
        />
      ))}
    </GrupoOpcionesEmbudo>
  );
}
