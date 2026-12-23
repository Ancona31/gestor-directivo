"use client";

import { useState } from "react";
import type { AvisoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerAvisosMesaAccion } from "@/lib/servidor/quirofano/mesa/extemporanea";
import { useLectura } from "./usar-lectura";

/**
 * Los avisos de la mesa que van arriba del calendario. Nunca lo mueven debajo del dedo: los que ya
 * hay llegan con la pantalla (`inicial`, los leyó el servidor), y lo que cambie mientras se arrastra
 * una cirugía (`quieto`) se pinta al soltarla.
 */
export function useAvisosMesa(
  inicial: AvisoMesa[] | undefined,
  clave: string,
  quieto = false,
): [AvisoMesa[], () => void] {
  const [leidos, recargar] = useLectura(
    () => leerAvisosMesaAccion().catch(fallaDeAccionCallada),
    true,
    clave,
    inicial,
  );
  const [pintados, setPintados] = useState(leidos);
  if (!quieto && pintados !== leidos) setPintados(leidos);
  return [(quieto ? pintados : leidos) ?? [], recargar];
}
