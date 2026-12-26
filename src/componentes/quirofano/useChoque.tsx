"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChoqueDeGuardado } from "@/componentes/ui";
import type { Choque, ClaveDeGuardado, DatoCambiado, Visto } from "@/lib/dominio/guardado";
import {
  guardarSinPisar,
  type ConDejo,
  type Paso,
  type Respuesta,
  type Resultado,
} from "@/lib/dominio/quirofano/guardar-sin-pisar";
import { ChoqueSinPoner } from "./ChoqueSinPoner";

/** Lo que dice la tarjeta (maqueta del 25-dic-2026) de un dato que otra persona ya cambió. */
export type TextosDeTarjeta = {
  titulo: string;
  tuyo: string;
  alAbrir?: string;
  textoDejar: string;
  /** Cómo se escribe lo que hay ahora. */
  ahora: string;
  descripcion?: string;
} & ({ textoPoner: string } | { sinPoner: string });

/**
 * Guardar sin pisar lo de otra persona, donde el guardado es un toque o un paso de algo más largo:
 *
 *   const { guardar, tarjeta } = useChoque(zona);
 *   const r = await guardar({ envio, visto, lanzar: (visto, clave) => accion({ …, visto, clave }), textos });
 *
 * Si choca, enseña la tarjeta y espera: «Poner» vuelve a guardar con lo que se enseñó como visto. «Dejar…» suelta solo
 * ese dato y guarda lo demás que diga `alDejar`; si no falta nada, `r` trae el `choque` y `dejo`, y la pantalla enseña
 * el de ahora. Con la X no se guarda nada y `r` trae el `choque`: la pantalla conserva lo escrito. Los textos con
 * `sinPoner` (el porqué) solo ofrecen dejar el de ahora. `tarjeta` va dentro de la pantalla.
 */
export function useChoque(zona?: string | null) {
  const [abierta, setAbierta] = useState<{ textos: TextosDeTarjeta; choque: Choque } | null>(null);
  const [ultima, setUltima] = useState(abierta);
  if (abierta && abierta !== ultima) setUltima(abierta);
  const responder = useRef<((x: Respuesta) => void) | null>(null);
  const clave = useRef<ClaveDeGuardado | null>(null);
  // Si la pantalla se va con la tarjeta abierta, no se guarda nada.
  useEffect(() => () => responder.current?.("cerrar"), []);

  const contestar = (x: Respuesta) => {
    setAbierta(null);
    responder.current?.(x);
    responder.current = null;
  };

  const guardar = useCallback(
    <T extends object, R extends Resultado>(
      d: Paso<T, R, TextosDeTarjeta> & {
        /** Lo que se veía al abrir. */
        visto: Visto<T>;
        alDejar?: (
          dato: DatoCambiado,
          nombres?: Record<string, string>,
        ) => Paso<T, R, TextosDeTarjeta> | null;
      },
    ): Promise<ConDejo<R>> =>
      guardarSinPisar({
        ...d,
        clave,
        preguntar: (choque, textos) =>
          new Promise<Respuesta>((resolver) => {
            responder.current = resolver;
            setAbierta({ textos, choque });
          }),
      }),
    [],
  );

  const v = (abierta ?? ultima)?.textos;
  const tarjeta = v ? (
    // Tocarla o arrastrarla no mueve la hoja que está debajo.
    <div className="contents" onPointerDown={(e) => e.stopPropagation()}>
      {"sinPoner" in v ? (
        <ChoqueSinPoner
          {...v}
          porque={v.sinPoner}
          choque={abierta?.choque ?? null}
          zona={zona}
          alCerrar={() => contestar("cerrar")}
          alDejar={() => contestar("dejar")}
        />
      ) : (
        <ChoqueDeGuardado
          modo="elegir"
          choque={abierta?.choque ?? null}
          alCerrar={() => contestar("cerrar")}
          alPoner={() => contestar("poner")}
          alDejar={() => contestar("dejar")}
          zona={zona}
          titulo={v.titulo}
          descripcion={v.descripcion}
          tuyo={v.tuyo}
          alAbrir={v.alAbrir}
          textoDejar={v.textoDejar}
          textoPoner={v.textoPoner}
          escribir={() => v.ahora}
        />
      )}
    </div>
  ) : null;
  return { guardar, tarjeta };
}
