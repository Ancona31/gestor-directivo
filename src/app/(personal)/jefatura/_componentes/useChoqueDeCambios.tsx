"use client";

import { useState, type ReactNode } from "react";
import { ChoqueDeGuardado, useVisto } from "@/componentes/ui";
import { type Choque } from "@/lib/dominio/guardado";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import type { Resultado } from "../acciones";
import type { ResultadoConChoque } from "@/lib/datos/jefatura/operaciones";

/** Qué enseña la tarjeta cuando otra persona cambió antes el mismo dato. */
interface Eleccion {
  titulo: string;
  /** Lo que se quería guardar, como valor del mismo dato: lo escribe `escribir`. */
  tuyo: unknown;
  textoDejar: string;
  textoPoner: string;
  /** Vuelve a guardar lo propio con lo que se acaba de enseñar como visto. */
  poner: () => void;
  /** «Dejar…»: quita de la pantalla lo que se escribió. Con la X, lo escrito se queda. */
  dejar?: () => void;
}

interface Hecho {
  mensaje: string;
  deshacer?: () => Promise<Resultado<unknown>>;
}

interface Pedido<T> {
  /** Lo que se manda, con lo visto: mientras no cambie, la clave es la misma. */
  envio: unknown;
  accion: (clave: string) => Promise<ResultadoConChoque<T>>;
  /** Sin esto el guardado no puede chocar. */
  alChocar?: (choque: Choque) => Eleccion;
  alGuardar: (valor: T) => Hecho;
  /** false también si chocó. */
  alTerminar?: (ok: boolean) => void;
}

type Conflicto = { choque: Choque } & (
  ({ modo: "elegir" } & Eleccion) | { modo: "deshacer"; tuyo: unknown }
);

const SIN_DATOS = {};

/** Los tres argumentos de `guardar` de `useCambios`. */
type ArgumentosDeGuardar<T> = [
  accion: () => Promise<Resultado<T | null>>,
  alGuardar: (valor: T | null) => Hecho | null,
  alTerminar: (ok: boolean) => void,
];

/**
 * Lo que `useCambios` necesita para guardar con la regla de «esto es lo que vi»: la clave contra
 * repetidos y, si otra persona cambió antes el mismo dato, la tarjeta de Base en lugar del error.
 *
 *   const { guardar, ocupado, limpiar } = useCambios();
 *   const { pedido, deshacer, tarjeta } = useChoqueDeCambios({ ocupado, limpiar, escribir });
 *   guardar(...pedido({ envio, accion, alChocar, alGuardar }));
 *
 * `escribir` da el texto de un valor de la base; corre al pintar, con los nombres al día.
 */
export function useChoqueDeCambios({
  ocupado,
  limpiar,
  escribir,
}: {
  ocupado: boolean;
  limpiar: () => void;
  escribir: (dato: string, valor: unknown) => string;
}) {
  const { clave, soltarClave, guardado } = useVisto("cambios", SIN_DATOS);
  // Se conserva al cerrar: la tarjeta sigue pintada mientras sale.
  const [conflicto, setConflicto] = useState<Conflicto | null>(null);
  const [abierta, setAbierta] = useState(false);

  function abrir(c: Conflicto) {
    setConflicto(c);
    setAbierta(true);
  }

  function pedido<T>(p: Pedido<T>): ArgumentosDeGuardar<T> {
    let choco = false;
    return [
      async () => {
        const r = await p.accion(clave(p.envio));
        // Ya no hay un dato que enseñar: se dice el error y volver a tocar es otro guardado.
        if (!r.ok && r.viejo) soltarClave();
        if (r.ok || !r.choque) return r;
        const choque = r.choque;
        // Sin tarjeta se dice el error; volver a tocar, ya sabiéndolo, es otro guardado.
        if (!p.alChocar) {
          soltarClave(choque);
          return r;
        }
        choco = true;
        const eleccion = p.alChocar(choque);
        const poner = () => {
          soltarClave(choque);
          eleccion.poner();
        };
        abrir({ modo: "elegir", choque, ...eleccion, poner });
        return { ok: true, valor: null };
      },
      (valor) => {
        if (choco) return null;
        guardado(SIN_DATOS);
        return p.alGuardar(valor as T);
      },
      (ok) => {
        if (!choco) setAbierta(false);
        p.alTerminar?.(ok && !choco);
      },
    ];
  }

  /** «Deshacer»: lo visto es lo que la persona dejó. Si alguien lo cambió después, se dice y no se pisa. */
  function deshacer(
    accion: (clave: string) => Promise<ResultadoConChoque<unknown>>,
    tuyo: unknown,
  ): () => Promise<Resultado<unknown>> {
    const suya = crypto.randomUUID();
    return async () => {
      const r = await accion(suya);
      if (!r.ok && r.choque) abrir({ modo: "deshacer", choque: r.choque, tuyo });
      return r;
    };
  }

  const dato = conflicto?.choque.tipo === "cambio" ? conflicto.choque.datos[0].dato : "";
  const comun = {
    choque: abierta ? (conflicto?.choque ?? null) : null,
    zona: ZONA_HORARIA,
    escribir,
    tuyo: conflicto ? escribir(dato, conflicto.tuyo) : "",
  };
  const tarjeta: ReactNode =
    conflicto?.modo === "elegir" ? (
      <ChoqueDeGuardado
        {...comun}
        modo="elegir"
        titulo={conflicto.titulo}
        textoDejar={conflicto.textoDejar}
        textoPoner={conflicto.textoPoner}
        alPoner={conflicto.poner}
        alCerrar={() => setAbierta(false)}
        alDejar={() => {
          setAbierta(false);
          conflicto.dejar?.();
        }}
        guardando={ocupado}
      />
    ) : conflicto ? (
      <ChoqueDeGuardado
        {...comun}
        modo="deshacer"
        alCerrar={() => {
          setAbierta(false);
          limpiar();
        }}
      />
    ) : null;

  return { pedido, deshacer, tarjeta };
}
