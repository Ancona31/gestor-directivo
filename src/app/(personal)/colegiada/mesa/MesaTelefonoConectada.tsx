"use client";

import { Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { MesaTelefono } from "@/componentes/quirofano/mesa/telefono/MesaTelefono";
import { sumarDias } from "@/lib/dominio/quirofano/dia";
import type { ItemCola, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { useQuirofanoEnVivo } from "../../quirofano/TableroConectado";

/**
 * La mesa del teléfono con Quirófano en vivo: el mismo mecanismo del tablero (aviso por el tema
 * `quirofano:<unidad>` y sondeo de la huella) refresca la página cuando otro aparta o mueve.
 */
export function MesaTelefonoConectada({
  lectura,
  cola,
  zona,
  huella,
  volver,
}: {
  lectura: LecturaMesa;
  cola: ItemCola[];
  zona: string | null;
  huella: string | null;
  /** A dónde lleva «‹»: la colegiada (persona de la colegiada, moderador) o Quirófano (jefe). */
  volver: string;
}) {
  useQuirofanoEnVivo(huella, lectura.lunes, sumarDias(lectura.lunes, 6));
  return (
    <MesaTelefono
      lectura={lectura}
      cola={cola}
      zona={zona}
      inicio={
        <EnlaceTransicion
          href={volver}
          transicion="volver"
          className="mt-volver"
          aria-label="Volver"
          data-pista="Volver"
        >
          <Icono nombre="chevron-derecha" tamano={20} className="rotate-180" />
        </EnlaceTransicion>
      }
    />
  );
}
