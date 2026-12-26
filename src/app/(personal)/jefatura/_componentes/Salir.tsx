"use client";

import { useTransition } from "react";
import { FilaLista, Lista } from "@/componentes/ui";
import { salirDeLaCuenta } from "@/app/(personal)/_acceso/salir-de-la-cuenta";
import { salirConCuidado } from "@/lib/navegacion/antes-de-salir";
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
          salirConCuidado(() =>
            guardarAccion(
              iniciar,
              {
                nombre: "Cerrar sesión",
                accion: salirDeLaCuenta,
                args: () => [],
                repetible: true,
                sinValor: true,
              },
              () => undefined,
            ),
          )
        }
      />
    </Lista>
  );
}
