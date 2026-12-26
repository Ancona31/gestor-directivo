"use client";

import { useState, type ReactNode } from "react";
import { useVisto } from "@/componentes/ui";
import type { ConVisto, Resultado } from "@/lib/datos/material/comun";
import { congelar, type Choque, type Visto } from "@/lib/dominio/guardado";
import {
  apartarChoque,
  esViejo,
  textosDeDosValores,
  type ConChoque,
  type DosValores,
} from "@/lib/material/guardado";
import { loQueSeManda } from "@/lib/material/repetir";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import type { useCambios } from "../../../jefatura/_componentes/useCambios";
import { TarjetaDeChoque } from "./TarjetaDeChoque";

/**
 * Lo que solo está o no está: activar o desactivar, quitar o reponer una clave (1364). Lo que se vio es siempre lo
 * contrario de lo que se manda. Si se perdió la respuesta, tocar otra vez manda la misma clave: contesta lo mismo, o abre
 * la tarjeta si otra persona lo regresó (con la protección apagada, solo se dice que cambió). `alDejar`: para volver a leer; no hay nada escrito que conservar.
 */
export function useDosValores<D extends DosValores>(
  dato: D,
  { guardar, ocupado }: Pick<ReturnType<typeof useCambios>, "guardar" | "ocupado">,
  alDejar?: () => void,
) {
  const { clave, guardado } = useVisto("dos-valores", {});
  const [choque, setChoque] = useState<Choque | null>(null);
  const [ultimo, setUltimo] = useState<{
    nombre: string;
    nuevo: boolean;
    ponerLoMio: (choque: Choque) => void;
  } | null>(null);

  function poner<T>(
    de: { id: string; nombre: string },
    nuevo: boolean,
    accion: (g: ConVisto<Record<D, boolean>>) => Promise<Resultado<T>>,
    alGuardar: (valor: T) => { mensaje: string } | null,
    tras: Choque | null = null,
  ) {
    const visto = congelar({ [dato]: !nuevo }) as Visto<Record<D, boolean>>;
    setUltimo({
      nombre: de.nombre,
      nuevo,
      ponerLoMio: (c) => poner(de, nuevo, accion, alGuardar, c),
    });
    guardar<ConChoque<T>>(
      () =>
        accion({ visto, clave: clave(loQueSeManda({ de: de.id, nuevo }, visto, tras)) })
          .catch(
            siFallaLaAccion(() => ({
              ok: false as const,
              error: "No hubo conexión. Vuelve a intentarlo.",
            })),
          )
          .then((r) => {
            if (esViejo(r)) {
              dejar();
            }
            return apartarChoque(r);
          }),
      (r) => {
        setChoque(r.choque);
        if (r.choque) return null;
        guardado({});
        return alGuardar(r.valor);
      },
      (ok) => {
        if (!ok) setChoque(null);
      },
    );
  }
  function dejar() {
    setChoque(null);
    // Ya vio cómo está: volver a tocar el botón es otro cambio, no una repetición.
    guardado({});
    alDejar?.();
  }

  const tarjeta: ReactNode = (
    <TarjetaDeChoque
      choque={choque}
      textos={() => textosDeDosValores(dato, ultimo?.nuevo ?? false)}
      descripcion={ultimo?.nombre}
      guardando={ocupado}
      alCerrar={dejar}
      alDejar={dejar}
      alPoner={() => choque && ultimo?.ponerLoMio(choque)}
    />
  );
  return { poner, tarjeta };
}
