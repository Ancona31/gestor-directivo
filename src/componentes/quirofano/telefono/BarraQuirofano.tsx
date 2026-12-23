"use client";

import { Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { destinoActivo } from "@/lib/navegacion/bloques";
import type { DestinoNavegacion } from "@/lib/navegacion/destino";
import "./barra.css";

/**
 * La barra de abajo del bloque Quirófano en el teléfono: Mi servicio, Colegiada, Solicitudes y Más
 * para la jefatura; los demás, solo lo suyo (`pestanasDeQuirofano`). La de los otros bloques no cambia.
 */
export function BarraQuirofano({
  destinos,
  activo,
}: {
  destinos: DestinoNavegacion[];
  activo: string;
}) {
  const actual = destinoActivo(destinos, activo);
  return (
    <nav aria-label="Secciones" data-fijo-abajo="" className="qt-barra md:hidden">
      <ul role="list">
        {destinos.map((d) => (
          <li key={d.href}>
            <EnlaceTransicion
              href={d.href}
              transicion={d.transicion ?? "pestana"}
              aria-current={d.href === actual ? "page" : undefined}
            >
              <Icono nombre={d.icono} tamano={22} />
              {d.etiquetaCorta ?? d.etiqueta}
            </EnlaceTransicion>
          </li>
        ))}
      </ul>
    </nav>
  );
}
