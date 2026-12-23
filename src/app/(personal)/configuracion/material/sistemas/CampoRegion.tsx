"use client";

import { useState } from "react";
import { Icono } from "@/componentes/ui";
import { nombreDeRegion, ORDEN_REGIONES, REGION_MAX } from "@/lib/material/sistemas";

const OTRA_REGION = "__otra";

/** Región del sistema: la lista anatómica (más las del servicio) u otra escrita a mano. */
export function CampoRegion({
  valor,
  regiones,
  alCambiar,
  invalida = false,
}: {
  valor: string;
  /** Las que ya usa el servicio. */
  regiones: readonly string[];
  alCambiar: (region: string) => void;
  invalida?: boolean;
}) {
  const lista = [...new Set([...ORDEN_REGIONES, ...regiones])];
  const [otra, setOtra] = useState(() => valor !== "" && !lista.includes(valor));
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <label className="flex min-w-0 flex-col gap-1">
        <span className="text-pie font-semibold text-texto-secundario">Región</span>
        <span className="relative flex">
          <select
            value={otra ? OTRA_REGION : valor}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setOtra(v === OTRA_REGION);
              alCambiar(v === OTRA_REGION ? "" : v);
            }}
            aria-invalid={invalida && !otra ? true : undefined}
            className="min-h-11 w-full appearance-none rounded-[10px] bg-relleno py-2 pr-10 pl-3 text-cuerpo text-texto outline-none focus-visible:outline-3 focus-visible:outline-foco aria-invalid:bg-rojo-suave"
          >
            <option value="">Elige la región</option>
            {lista.map((r) => (
              <option key={r} value={r}>
                {nombreDeRegion(r)}
              </option>
            ))}
            <option value={OTRA_REGION}>Otra región…</option>
          </select>
          <Icono
            nombre="ordenar"
            tamano={18}
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-acento"
          />
        </span>
      </label>
      {otra ? (
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-pie font-semibold text-texto-secundario">Nombre de la región</span>
          <input
            value={valor}
            onChange={(e) => alCambiar(e.currentTarget.value)}
            maxLength={REGION_MAX}
            autoComplete="off"
            placeholder="p. ej. mano y muñeca"
            aria-invalid={invalida ? true : undefined}
            className="min-h-11 w-full rounded-[10px] bg-relleno px-3 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco aria-invalid:bg-rojo-suave"
          />
        </label>
      ) : null}
    </div>
  );
}
