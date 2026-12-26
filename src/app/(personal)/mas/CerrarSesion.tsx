"use client";

import { useTransition } from "react";
import { FilaLista } from "@/componentes/ui";
import { RUTA_DESBLOQUEAR } from "@/lib/acceso/rutas-acceso";
import { bloquearAhora } from "@/lib/servidor/acceso-personal";
import { salirDeLaCuenta } from "@/app/(personal)/_acceso/salir-de-la-cuenta";
import { salirConCuidado } from "@/lib/navegacion/antes-de-salir";
import { guardarAccion } from "@/lib/navegacion/acciones";
import { dejarPestana } from "@/lib/navegacion/pestana";

/**
 * "Cerrar sesión" del teléfono. El jefe sale de su cuenta. En un dispositivo del personal se
 * bloquea (como "Bloquear ahora"): para volver a entrar pide su huella, cara o PIN, y el enlace
 * personal no se gasta (son dos dispositivos como máximo).
 */
export function CerrarSesion({ esJefe }: { esJefe: boolean }) {
  const [saliendo, iniciar] = useTransition();
  return (
    <FilaLista
      icono="puerta"
      colorIcono="gris"
      titulo={saliendo ? "Cerrando sesión…" : "Cerrar sesión"}
      detalle={esJefe ? undefined : "Para volver a entrar se pide tu huella, cara o PIN"}
      deshabilitada={saliendo}
      chevron={false}
      onClick={() =>
        salirConCuidado(() =>
          guardarAccion(
            iniciar,
            {
              nombre: "Cerrar sesión",
              accion: esJefe ? salirDeLaCuenta : bloquearAhora,
              args: () => [],
              repetible: true,
              sinValor: true,
            },
            () => {
              if (!esJefe) dejarPestana(RUTA_DESBLOQUEAR);
            },
          ),
        )
      }
    />
  );
}
