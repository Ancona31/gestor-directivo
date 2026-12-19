"use client";

import { useRef } from "react";
import { Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { AvisosMesa } from "@/componentes/quirofano/mesa/autorizar/AvisosMesa";
import { BandejaPorAutorizar } from "@/componentes/quirofano/mesa/autorizar/BandejaPorAutorizar";
import { BotonOficial } from "@/componentes/quirofano/mesa/impresos/BotonOficial";
import { PasoCierre } from "@/componentes/quirofano/mesa/junta/PasoCierre";
import { sumarDias } from "@/lib/dominio/quirofano/dia";
import { semanaCorta } from "@/lib/dominio/quirofano/mesa/oficial";
import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";

/** Las piezas de P4 juntas para el moderador (avisos, bandeja, oficial y cierre de la semana). */
export function PorAutorizarModerador({ lectura }: { lectura: LecturaMesa }) {
  const bandeja = useRef<HTMLDivElement>(null);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <nav aria-label="Semana" className="flex items-center gap-2">
        <EnlaceTransicion
          href={`?semana=${sumarDias(lectura.lunes, -7)}`}
          transicion="volver"
          className="inline-grid size-9 place-items-center rounded-full text-acento"
          aria-label="Semana anterior"
        >
          <Icono nombre="chevron-derecha" tamano={18} className="rotate-180" />
        </EnlaceTransicion>
        <h2 className="text-titulo-3 tabular-nums">Semana {semanaCorta(lectura.lunes)}</h2>
        <EnlaceTransicion
          href={`?semana=${sumarDias(lectura.lunes, 7)}`}
          transicion="avanzar"
          className="inline-grid size-9 place-items-center rounded-full text-acento"
          aria-label="Semana siguiente"
        >
          <Icono nombre="chevron-derecha" tamano={18} />
        </EnlaceTransicion>
      </nav>
      <AvisosMesa
        lectura={lectura}
        alAbrirBandeja={() =>
          bandeja.current?.scrollIntoView({ behavior: "smooth", block: "start" })
        }
      />
      <div ref={bandeja}>
        <BandejaPorAutorizar lectura={lectura} />
      </div>
      <BotonOficial lunes={lectura.lunes} variante="tarjeta" />
      <PasoCierre lectura={lectura} />
    </div>
  );
}
