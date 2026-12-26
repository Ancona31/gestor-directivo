"use client";

import { useCallback, useState } from "react";
import {
  clavesDeGuardado,
  congelar,
  vistoTrasChoque,
  type Choque,
  type Visto,
} from "@/lib/dominio/guardado";

/**
 * Lo que la persona vio al abrir, congelado: aunque el «en vivo» refresque `datos` mientras escribe, `visto` sigue
 * siendo lo que tenía enfrente. `abierto` es lo que está editando (p. ej. el id del paciente, o null si la hoja está
 * cerrada): al cambiar a otro, o al cerrar y volver a abrir, se congela de nuevo.
 *
 *   const { visto, clave, trasChoque, guardado } = useVisto(abierta ? estanciaId : null, { cama });
 *   guardar({ nuevo: { cama: nueva }, visto, clave: clave({ cama: nueva }) })
 *
 * - `clave(envio)`: la clave contra repetidos; la misma mientras se reintente lo mismo.
 * - `trasChoque(choque)`: al elegir «Poner lo mío»; devuelve el nuevo `visto` para volver a guardar en ese momento, ya con otra
 *   clave.
 * - `soltarClave(choque)`: solo eso último, para quien arma su propio `visto` con `vistoTrasChoque`.
 * - `guardado(datos)`: si la hoja sigue abierta después de guardar, lo visto pasa a ser lo que quedó.
 */
export function useVisto<T extends object>(abierto: string | null, datos: T) {
  const [foto, setFoto] = useState(() => ({ de: abierto, visto: congelar(datos) }));
  if (foto.de !== abierto) setFoto({ de: abierto, visto: congelar(datos) });
  const [claves] = useState(() => clavesDeGuardado());

  const clave = useCallback((envio: unknown) => claves.clave([abierto, envio]), [abierto, claves]);
  const poner = useCallback(
    (visto: Visto<T>) => {
      setFoto({ de: abierto, visto });
      return visto;
    },
    [abierto],
  );
  const trasChoque = useCallback(
    (choque: Choque) => {
      claves.soltar(choque);
      return poner(vistoTrasChoque(foto.visto, choque));
    },
    [claves, foto.visto, poner],
  );
  const guardado = useCallback(
    (quedo: T) => {
      claves.soltar();
      return poner(congelar(quedo));
    },
    [claves, poner],
  );
  return { visto: foto.visto, clave, trasChoque, soltarClave: claves.soltar, guardado };
}
