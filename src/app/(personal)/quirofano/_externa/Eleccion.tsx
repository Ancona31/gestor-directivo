"use client";

import { useId } from "react";
import { clases } from "@/componentes/ui";

export interface OpcionEleccion<T extends string> {
  valor: T;
  etiqueta: string;
}

/**
 * Segmentos de iOS que pueden empezar SIN elegir (el formulario no contesta por el médico: «¿Está
 * incapacitado?» queda en blanco hasta que lo toca, y la base exige la respuesta). Por dentro son
 * radios nativos: flechas, espacio y lector de pantalla funcionan sin código extra. Mismo dibujo
 * que `ControlSegmentado`; la píldora solo aparece cuando hay elección.
 */
export function Eleccion<T extends string>({
  etiqueta,
  opciones,
  valor,
  alCambiar,
  invalida = false,
  deshabilitada = false,
}: {
  etiqueta: string;
  opciones: readonly OpcionEleccion<T>[];
  valor: T | null;
  alCambiar: (valor: T) => void;
  invalida?: boolean;
  deshabilitada?: boolean;
}) {
  const nombre = useId();
  const n = opciones.length;
  const indice = opciones.findIndex((o) => o.valor === valor);
  return (
    <div
      role="radiogroup"
      aria-label={etiqueta}
      aria-invalid={invalida || undefined}
      data-eleccion={etiqueta}
      className={clases(
        "relative isolate grid h-[34px] w-fit shrink-0 rounded-[10px] bg-relleno p-[2px] select-none",
        invalida && "outline-2 outline-offset-1 outline-rojo-texto/70",
        deshabilitada && "pointer-events-none opacity-50",
      )}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      {indice >= 0 ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-[2px] left-[2px] -z-10 rounded-[8px] bg-superficie shadow-[0_3px_8px_var(--sombra-1),0_3px_1px_rgb(0_0_0/0.04),0_0_0_0.5px_var(--vidrio-canto)] transition-transform duration-(--duracion-control) ease-(--ease-control) dark:bg-[#636366]"
          style={{ width: `calc((100% - 4px) / ${n})`, transform: `translateX(${indice * 100}%)` }}
        />
      ) : null}
      {opciones.map((o, i) => {
        const marcada = i === indice;
        return (
          <label
            key={o.valor}
            className={clases(
              "relative flex min-w-0 max-md:min-w-12 cursor-pointer items-center justify-center rounded-[8px] px-3 text-[0.875rem] font-medium tracking-[-0.01em] whitespace-nowrap",
              "after:absolute after:inset-x-0 after:-inset-y-[7px] after:content-['']",
              "has-focus-visible:outline-2 has-focus-visible:outline-foco",
              marcada ? "font-semibold text-texto" : "text-texto active:opacity-60",
            )}
          >
            <input
              type="radio"
              name={nombre}
              value={o.valor}
              checked={marcada}
              disabled={deshabilitada}
              onChange={() => alCambiar(o.valor)}
              className="sr-only"
            />
            <span className="truncate">{o.etiqueta}</span>
          </label>
        );
      })}
    </div>
  );
}
