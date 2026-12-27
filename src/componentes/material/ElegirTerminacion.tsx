"use client";

import type { Terminacion } from "@/lib/material/terminaciones";

/** Cuál de las terminaciones de una clave: son piezas distintas. No elegir no impide pedir ni guardar. */
export function ElegirTerminacion({
  opciones,
  elegida,
  nombre,
  alElegir,
}: {
  opciones: readonly Terminacion[];
  elegida: string;
  nombre: string;
  alElegir: (terminacion: string) => void;
}) {
  if (opciones.length < 2) return null;
  const suya = opciones.find((o) => o.terminacion === elegida);
  return (
    <span className="mto-sug" role="group" aria-label={`Terminación de ${nombre}`}>
      {opciones.map((o) => (
        <button
          key={o.terminacion}
          type="button"
          aria-pressed={o.terminacion === elegida}
          title={o.descripcion ?? undefined}
          onClick={() => alElegir(o.terminacion)}
        >
          {o.terminacion}
        </button>
      ))}
      {suya?.descripcion ? (
        <small className="basis-full">{suya.descripcion}</small>
      ) : elegida ? null : (
        <small className="mto-falta">Falta elegir la terminación</small>
      )}
    </span>
  );
}
