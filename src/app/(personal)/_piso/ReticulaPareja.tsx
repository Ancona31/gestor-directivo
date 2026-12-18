"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { columnasPara, repartirEnColumnas } from "@/lib/dominio/tarjeta-paciente";

const HUECO = 12;

/**
 * La retícula pareja de la tarjeta (maqueta aprobada): cada bloque, en su orden, va a la columna
 * más baja; al plegar uno, los de abajo suben solos. Los bloques NO cambian de lugar en el árbol
 * (solo de posición): lo que tienen abierto adentro (una hoja, lo ya leído) no se pierde al
 * reacomodarse. Antes de medir (servidor, primer cuadro) van uno debajo de otro.
 * Con «reducir movimiento», se reacomodan sin deslizarse.
 */
export function ReticulaPareja({ bloques }: { bloques: { clave: string; nodo: ReactNode }[] }) {
  const caja = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState<{ ancho: number; alturas: Record<string, number> } | null>(
    null,
  );

  useLayoutEffect(() => {
    const el = caja.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const medir = () => {
      const alturas: Record<string, number> = {};
      for (const hijo of el.querySelectorAll<HTMLElement>(":scope > [data-bloque]"))
        alturas[hijo.dataset.bloque!] = hijo.offsetHeight;
      const ancho = el.clientWidth;
      setMedida((m) => {
        if (
          m &&
          Math.abs(m.ancho - ancho) < 1 &&
          Object.keys(alturas).length === Object.keys(m.alturas).length &&
          Object.entries(alturas).every(([k, h]) => Math.abs((m.alturas[k] ?? -1) - h) < 0.5)
        )
          return m;
        return { ancho, alturas };
      });
    };
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    for (const hijo of el.querySelectorAll<HTMLElement>(":scope > [data-bloque]")) o.observe(hijo);
    return () => o.disconnect();
  }, [bloques.map((b) => b.clave).join(" ")]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = medida ? columnasPara(medida.ancho) : 1;
  const reparto =
    medida && n > 1
      ? repartirEnColumnas(
          bloques.map((b) => medida.alturas[b.clave] ?? 0),
          n,
          HUECO,
        )
      : null;

  // El primer acomodo no se desliza (los bloques no entran volando desde la esquina).
  const [animable, setAnimable] = useState(false);
  const hayReparto = reparto !== null;
  useEffect(() => {
    if (!hayReparto || animable) return;
    const id = requestAnimationFrame(() => setAnimable(true));
    return () => cancelAnimationFrame(id);
  }, [hayReparto, animable]);

  return (
    <div
      ref={caja}
      data-reticula-tarjeta=""
      data-columnas={reparto ? n : 1}
      className={reparto ? "relative" : "flex flex-col gap-3"}
      style={reparto ? { height: reparto.alto } : undefined}
    >
      {bloques.map((b, i) => {
        const lugar = reparto?.lugares[i];
        return (
          <div
            key={b.clave}
            data-bloque={b.clave}
            className={
              lugar
                ? animable
                  ? "absolute top-0 left-0 transition-transform duration-(--duracion-lenta) ease-(--ease-resorte) motion-reduce:transition-none"
                  : "absolute top-0 left-0"
                : "min-w-0"
            }
            style={
              lugar
                ? {
                    width: `calc((100% - ${(n - 1) * HUECO}px) / ${n})`,
                    transform: `translate3d(calc(${lugar.columna} * (100% + ${HUECO}px)), ${lugar.arriba}px, 0)`,
                  }
                : undefined
            }
          >
            {b.nodo}
          </div>
        );
      })}
    </div>
  );
}
