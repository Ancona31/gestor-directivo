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
 * Control segmentado de iOS, estilo 5C "sobrio": el indicador se desliza con un
 * resorte crítico rápido (1 · 0.24 s) sin estirarse; si cambias a media
 * animación, sale desde donde va (transición CSS con curva --ease-control).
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
  const hallado = opciones.findIndex((o) => o.valor === actual);
  // `valor=""` sin esa opción: se ve otra cosa, ninguna marcada.
  const indice = hallado < 0 && valor !== "" ? 0 : hallado;
  const n = opciones.length;

  return (
    <div
      role="radiogroup"
      aria-label={etiqueta}
      className={clases(
        "relative isolate grid h-[34px] rounded-[10px] bg-relleno p-[2px] select-none",
        anchoCompleto ? "w-full" : "w-fit",
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      {/* La píldora: ancho de un segmento, se traslada en múltiplos de su propio ancho. */}
      <span
        aria-hidden="true"
        hidden={indice < 0}
        className="absolute inset-y-[2px] left-[2px] -z-10 rounded-[8px] bg-superficie shadow-[0_3px_8px_var(--sombra-1),0_3px_1px_rgb(0_0_0/0.04),0_0_0_0.5px_var(--vidrio-canto)] transition-transform duration-(--duracion-control) ease-(--ease-control) dark:bg-[#636366]"
        style={{ width: `calc((100% - 4px) / ${n})`, transform: `translateX(${indice * 100}%)` }}
      />
      {opciones.map((o, i) => {
        const marcada = i === indice;
        return (
          <label
            key={o.valor}
            className={clases(
              "relative flex min-w-0 cursor-pointer items-center justify-center rounded-[8px] text-[0.875rem] font-medium tracking-[-0.01em] whitespace-nowrap",
              // Con cinco o más segmentos (el filtro del censo a 390 px) el texto cabe entero.
              n >= 5 ? "px-1" : "px-3.5",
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
