"use client";

import { useState, type ReactNode } from "react";
import { ChoqueDeGuardado, useVisto } from "@/componentes/ui";
import { type Choque } from "@/lib/dominio/guardado";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import type { Resultado } from "../acciones";
import type { ResultadoConChoque } from "@/lib/datos/jefatura/operaciones";
import { useCambios } from "./useCambios";

/** Qué enseña la tarjeta cuando otra persona cambió antes el mismo dato. */
interface Eleccion {
  titulo: string;
  /** Lo que se quería guardar, como valor del mismo dato: lo escribe `escribir`. */
  tuyo: unknown;
  textoDejar: string;
  textoPoner: string;
  /** Vuelve a guardar lo propio con lo que se acaba de enseñar como visto. */
  poner: () => void;
}

interface Pedido<T> {
  /** Lo que se manda, con lo visto: mientras no cambie, la clave es la misma. */
  envio: unknown;
  accion: (clave: string) => Promise<ResultadoConChoque<T>>;
  /** Sin esto el guardado no puede chocar. */
  alChocar?: (choque: Choque) => Eleccion;
  alGuardar: (valor: T) => { mensaje: string; deshacer?: () => Promise<Resultado<unknown>> };
  /** false también si chocó. */
  alTerminar?: (ok: boolean) => void;
}

type Conflicto = { choque: Choque } & (
  ({ modo: "elegir" } & Eleccion) | { modo: "deshacer"; tuyo: unknown }
);

const SIN_DATOS = {};

/**
 * `useCambios` para lo que guarda con la regla de «esto es lo que vi»: lleva la clave contra
 * repetidos y, si otra persona cambió antes el mismo dato, abre la tarjeta de Base en lugar del
 * error. `escribir` da el texto de un valor de la base; corre al pintar, con los nombres al día.
 */
export function useGuardadoConVisto(escribir: (dato: string, valor: unknown) => string) {
  const { guardar: guardarCambio, limpiar, ...cambios } = useCambios();
  const { clave, guardado } = useVisto("cambios", SIN_DATOS);
  // Se conserva al cerrar: la tarjeta sigue pintada mientras sale.
  const [conflicto, setConflicto] = useState<Conflicto | null>(null);
  const [abierta, setAbierta] = useState(false);

  function abrir(c: Conflicto) {
    setConflicto(c);
    setAbierta(true);
  }

  function guardar<T>(p: Pedido<T>) {
    let choco = false;
    guardarCambio<T | null>(
      async () => {
        const r = await p.accion(clave(p.envio));
        if (!("choque" in r) || !p.alChocar) return r;
        choco = true;
        abrir({ modo: "elegir", choque: r.choque, ...p.alChocar(r.choque) });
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
    );
  }

  /** «Deshacer»: lo visto es lo que la persona dejó. Si alguien lo cambió después, se dice y no se pisa. */
  function deshacer(
    accion: (clave: string) => Promise<ResultadoConChoque<unknown>>,
    tuyo: unknown,
  ): () => Promise<Resultado<unknown>> {
    const suya = crypto.randomUUID();
    return async () => {
      const r = await accion(suya);
      if ("choque" in r) abrir({ modo: "deshacer", choque: r.choque, tuyo });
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
        guardando={cambios.ocupado}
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

  return { ...cambios, guardar, deshacer, tarjeta };
}
