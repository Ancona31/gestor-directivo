"use client";

import { useCallback } from "react";
import type { Visto } from "@/lib/dominio/guardado";
import type { Resultado } from "@/lib/dominio/quirofano/guardar-sin-pisar";
import {
  envioDe,
  textosDeDeshecho,
  textosDeOp,
  vistoDe,
  type OpSinPisar,
  type QuienEs,
} from "@/lib/dominio/quirofano/mi-servicio/sin-pisar";
import { useChoque } from "../useChoque";

/** Lo que va con el guardado: lo que se veía y la clave contra repetidos. */
export type ConVisto = { visto?: Visto<object>; clave?: string };
/** Lo último que se mandó como visto: tras confirmar el festivo o el protocolo se sigue con lo que ya se enseñó. */
export type LoVisto = { current?: Visto<object> };

/**
 * Los guardados de «Mi servicio», en computadora y teléfono, sin pisar lo de otra persona. Si ya la cambió, enseña la
 * tarjeta y espera. Al deshacer no se ofrece poner lo suyo: solo se dice qué hay. `tarjeta` va dentro de la pantalla.
 */
export function useSinPisar(zona: string | null | undefined) {
  const { guardar, deshacer, tarjeta } = useChoque(zona);
  const sinPisar = useCallback(
    async <R extends NonNullable<Resultado>>(
      op: OpSinPisar,
      quien: QuienEs & { deshaciendo?: boolean; visto?: LoVisto },
      lanzar: (v: ConVisto) => Promise<R>,
    ): Promise<R> => {
      const visto = quien.visto?.current ?? vistoDe(op, quien.lectura);
      if (!visto) return lanzar({});
      const comun = {
        envio: envioDe(op),
        visto,
        lanzar: (v: Visto<object>, clave: string) => {
          if (quien.visto) quien.visto.current = v;
          return lanzar({ visto: v, clave });
        },
      };
      return quien.deshaciendo
        ? deshacer({ ...comun, textos: (d) => textosDeDeshecho(op, d, visto, quien) })
        : // Trae también `dejo`, si se tocó «Dejar…».
          (guardar({ ...comun, textos: (d, v) => textosDeOp(op, d, v, quien) }) as Promise<R>);
    },
    [guardar, deshacer],
  );
  return { sinPisar, tarjeta };
}
