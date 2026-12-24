"use client";

import { useTransition } from "react";
import { FilaLista, Lista } from "@/componentes/ui";
import { salirJefe } from "@/lib/servidor/jefatura";
import { guardarAccion } from "@/lib/navegacion/acciones";

/** Cierra la sesión del jefe en este navegador. */
export function Salir() {
  const [saliendo, iniciar] = useTransition();
  return (
    <Lista>
      <FilaLista
        accion
        destructiva
        deshabilitada={saliendo}
        titulo={saliendo ? "Saliendo…" : "Salir de la jefatura"}
        onClick={() =>
          guardarAccion(
            iniciar,
            {
              nombre: "Cerrar sesión",
              accion: salirJefe,
              args: () => [],
              repetible: true,
              sinValor: true,
            },
            () => undefined,
          )
        }
      />
    </Lista>
  );
}
