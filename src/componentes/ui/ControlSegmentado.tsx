"use client";

import { useId, useState, type ReactNode } from "react";
import { clases } from "./clases";

export interface OpcionSegmento {
  valor: string;
  etiqueta: ReactNode;
  /** Texto accesible si la etiqueta es solo un ícono. */
  etiquetaAccesible?: string;
}

export interface PropsControlSegmentado {
  /** Nombre accesible del grupo, p. ej. "Filtrar pacientes". */
  etiqueta: string;
  opciones: OpcionSegmento[];
  valor?: string;
  valorInicial?: string;
  alCambiar?: (valor: string) => void;
  /** Ocupa todo el ancho disponible. */
  anchoCompleto?: boolean;
  className?: string;
}

/**
 * Control segmentado de iOS. La píldora se desliza con un resorte (transición
 * CSS con curva de resorte: si cambias a media animación, sale desde donde va).
 * Por dentro son radios nativos: flechas del teclado y lectores de pantalla
 * funcionan sin código extra.
 */
export function ControlSegmentado({
  etiqueta,
  opciones,
  valor,
  valorInicial,
  alCambiar,
  anchoCompleto = false,
  className,
}: PropsControlSegmentado) {
  const nombre = useId();
  const [interno, setInterno] = useState(valorInicial ?? opciones[0]?.valor);
  const actual = valor ?? interno;
  const indice = Math.max(
    0,
    opciones.findIndex((o) => o.valor === actual),
  );
  const n = opciones.length;

  return (
    <div
      role="radiogroup"
      aria-label={etiqueta}
      className={clases(
        "relative isolate grid h-9 rounded-full bg-relleno p-[3px] select-none",
        anchoCompleto ? "w-full" : "w-fit",
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      {/* La píldora: ancho de un segmento, se traslada en múltiplos de su propio ancho. */}
      <span
        aria-hidden="true"
        className="absolute inset-y-[3px] left-[3px] -z-10 rounded-full bg-superficie shadow-[0_3px_8px_rgb(0_0_0/0.12),0_3px_1px_rgb(0_0_0/0.04)] transition-transform duration-(--duracion-lenta) ease-resorte dark:bg-[#636366]"
        style={{ width: `calc((100% - 6px) / ${n})`, transform: `translateX(${indice * 100}%)` }}
      />
      {opciones.map((o, i) => {
        const marcada = i === indice;
        return (
          <label
            key={o.valor}
            className={clases(
              "relative flex min-w-0 cursor-pointer items-center justify-center rounded-full px-3.5 text-pie whitespace-nowrap",
              "transition-[color,font-weight] duration-(--duracion-rapida)",
              // El área táctil llega a 44 px aunque el dibujo mida 30.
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
              onChange={() => {
                if (valor === undefined) setInterno(o.valor);
                alCambiar?.(o.valor);
              }}
              aria-label={o.etiquetaAccesible}
              className="sr-only"
            />
            <span className="truncate">{o.etiqueta}</span>
          </label>
        );
      })}
    </div>
  );
}
