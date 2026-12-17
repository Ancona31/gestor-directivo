"use client";

import { useEffect, useRef } from "react";
import { clases, EnlaceTransicion } from "@/componentes/ui";
import { PESTANAS_PERSONAS, type ClavePestanaPersonas } from "@/lib/navegacion/configuracion";

/**
 * Las pestañas de Personas y acceso (decisión de Ángel: una por tipo de persona). Una tira de
 * vidrio con scroll interno: en el teléfono se desliza de lado sin que la página se mueva, y la
 * pestaña actual queda a la vista. «Solicitudes» lleva el número de quienes esperan.
 */
export function PestanasPersonas({
  actual,
  esperan,
  className,
}: {
  actual: ClavePestanaPersonas;
  /** Personas que esperan autorización (la insignia de «Solicitudes»); 0 sin insignia. */
  esperan: number;
  className?: string;
}) {
  const tira = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = tira.current?.querySelector<HTMLElement>("[aria-current='page']");
    const caja = tira.current;
    if (!el || !caja) return;
    // Solo dentro de la tira (nunca desplaza la página): la actual, completa a la vista.
    const izq = el.offsetLeft - 8;
    const der = el.offsetLeft + el.offsetWidth + 8 - caja.clientWidth;
    if (caja.scrollLeft > izq) caja.scrollLeft = izq;
    else if (caja.scrollLeft < der) caja.scrollLeft = der;
  }, [actual]);
  return (
    <nav aria-label="Tipos de persona" className={clases("min-w-0", className)}>
      <div
        ref={tira}
        data-pestanas-personas=""
        className="flex max-w-full gap-0.5 overflow-x-auto overscroll-x-contain rounded-[10px] bg-relleno p-0.5 [scrollbar-width:none] md:w-fit [&::-webkit-scrollbar]:hidden"
      >
        {PESTANAS_PERSONAS.map((p) => {
          const esta = p.clave === actual;
          return (
            <EnlaceTransicion
              key={p.clave}
              href={p.href}
              transicion="pestana"
              aria-current={esta ? "page" : undefined}
              data-pestana={p.clave}
              className={clases(
                "relative inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3.5 text-subencabezado whitespace-nowrap text-texto transition-[background-color,box-shadow] duration-(--duracion-corta) active:opacity-60 motion-reduce:transition-none",
                esta
                  ? "bg-superficie font-semibold shadow-[0_3px_8px_var(--sombra-1),0_0_0_0.5px_var(--vidrio-canto)]"
                  : "font-medium",
              )}
            >
              {p.etiqueta}
              {p.clave === "solicitudes" && esperan > 0 ? (
                <span
                  data-insignia-solicitudes=""
                  aria-label={`${esperan} ${esperan === 1 ? "espera" : "esperan"}`}
                  className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rojo px-[5px] text-[0.6875rem] font-bold text-sobre-rojo tabular-nums"
                >
                  {esperan}
                </span>
              ) : null}
            </EnlaceTransicion>
          );
        })}
      </div>
    </nav>
  );
}
