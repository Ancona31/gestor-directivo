"use client";

import { useCallback, useTransition } from "react";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { releerPantalla } from "./acciones";
import { soloLeer } from "@/lib/navegacion/fila";

/**
 * Vuelve a leer la pantalla por detrás, ya confirmado el cambio: lo que sale del pedido fuera de su
 * tarjeta (el pendiente que cerró la base, la lista de urgencias). En una transición: nada se desmonta.
 * Por una acción y no con `router.refresh()`, que además tira lo precargado de todos los enlaces y los
 * vuelve a pedir (unos 7 viajes más en el censo).
 */
export function useReleerPantalla(): () => void {
  const [, iniciar] = useTransition();
  return useCallback(
    () =>
      iniciar(async () => {
        await soloLeer(releerPantalla).catch(fallaDeAccionCallada);
      }),
    [],
  );
}
