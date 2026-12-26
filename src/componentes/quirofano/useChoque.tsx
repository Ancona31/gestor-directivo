"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChoqueDeGuardado } from "@/componentes/ui";
import {
  claveDe,
  vistoTrasChoque,
  type Choque,
  type ClaveDeGuardado,
  type DatoCambiado,
  type Visto,
} from "@/lib/dominio/guardado";

/** Lo que dice la tarjeta (maqueta del 25-dic-2026) de un dato que otra persona ya cambió. */
export interface TextosDeTarjeta {
  titulo: string;
  tuyo: string;
  alAbrir?: string;
  textoDejar: string;
  textoPoner: string;
  /** Cómo se escribe lo que hay ahora. */
  ahora: string;
  descripcion?: string;
}

/** «Deshacer» cuando otra persona ya cambió ese dato: solo se dice qué hay (maqueta del 25-dic-2026). */
export interface TextosDeDeshacer {
  tuyo: string;
  ahora: string;
  descripcion?: string;
}

type Abierta = { choque: Choque } & (
  ({ modo: "elegir" } & TextosDeTarjeta) | ({ modo: "deshacer" } & TextosDeDeshacer)
);

type Resultado = {
  ok: boolean;
  choque?: Choque | null;
  /** Lo que solo sirve para enseñar el choque: los nombres del catálogo, por código. */
  nombres?: Record<string, string>;
} | null;

/**
 * Guardar sin pisar lo de otra persona, donde el guardado es un toque o un paso de algo más largo:
 *
 *   const { guardar, tarjeta } = useChoque(zona);
 *   const r = await guardar({ envio, visto, lanzar: (visto, clave) => accion({ …, visto, clave }), textos });
 *
 * Si choca, enseña la tarjeta y espera: «Poner» vuelve a guardar con lo que se enseñó como visto; dejarlo (o cerrarla)
 * no guarda nada y `r` trae el `choque`, para que la pantalla conserve lo escrito. `tarjeta` va dentro de la pantalla.
 *
 * `deshacer({ envio, visto, lanzar, textos })`: lo mismo para «Deshacer», donde lo visto es lo que la persona dejó. Si
 * otra ya lo cambió, no se pisa ni se ofrece hacerlo: se dice qué hay.
 */
export function useChoque(zona?: string | null) {
  const [abierta, setAbierta] = useState<Abierta | null>(null);
  const [ultima, setUltima] = useState(abierta);
  if (abierta && abierta !== ultima) setUltima(abierta);
  const responder = useRef<((poner: boolean) => void) | null>(null);
  const clave = useRef<ClaveDeGuardado | null>(null);
  // Si la pantalla se va con la tarjeta abierta, no se guarda nada.
  useEffect(() => () => responder.current?.(false), []);

  const contestar = (poner: boolean) => {
    setAbierta(null);
    responder.current?.(poner);
    responder.current = null;
  };

  const guardar = useCallback(
    async <T extends object, R extends Resultado>({
      envio,
      visto: alAbrir,
      lanzar,
      textos,
    }: {
      /** Lo que se guarda: repetir lo mismo lleva la misma clave. */
      envio: unknown;
      visto: Visto<T>;
      lanzar: (visto: Visto<T>, clave: string) => Promise<R>;
      textos: (
        dato: DatoCambiado,
        visto: Visto<T>,
        nombres?: Record<string, string>,
      ) => TextosDeTarjeta;
    }): Promise<R> => {
      let visto = alAbrir;
      for (;;) {
        clave.current = claveDe(clave.current, envio, () => crypto.randomUUID());
        const r = await lanzar(visto, clave.current.clave);
        if (r?.ok) clave.current = null;
        const c = r && !r.ok ? r.choque : null;
        if (!c || c.tipo === "egresado") return r;
        // Un dato a la vez; si hay otro, la base lo dice al volver a guardar.
        const choque: Choque = { ...c, datos: c.datos.slice(0, 1) };
        const poner = await new Promise<boolean>((resolver) => {
          responder.current = resolver;
          setAbierta({
            modo: "elegir",
            ...textos(choque.datos[0], visto, r?.nombres),
            choque,
          });
        });
        if (!poner) return r;
        visto = vistoTrasChoque(visto, choque);
      }
    },
    [],
  );

  const deshacer = useCallback(
    async <T extends object, R extends Resultado>({
      envio,
      visto,
      lanzar,
      textos,
    }: {
      envio: unknown;
      /** Lo que la persona dejó. */
      visto: Visto<T>;
      lanzar: (visto: Visto<T>, clave: string) => Promise<R>;
      textos: (dato: DatoCambiado) => TextosDeDeshacer;
    }): Promise<R> => {
      clave.current = claveDe(clave.current, envio, () => crypto.randomUUID());
      const r = await lanzar(visto, clave.current.clave);
      if (r?.ok) clave.current = null;
      const c = r && !r.ok ? r.choque : null;
      if (c && c.tipo !== "egresado") {
        const choque: Choque = { ...c, datos: c.datos.slice(0, 1) };
        setAbierta({ modo: "deshacer", ...textos(choque.datos[0]), choque });
      }
      return r;
    },
    [],
  );

  const v = abierta ?? ultima;
  const comun = v && {
    choque: abierta?.choque ?? null,
    alCerrar: () => contestar(false),
    zona,
    tuyo: v.tuyo,
    descripcion: v.descripcion,
    escribir: () => v.ahora,
  };
  const tarjeta =
    v && comun ? (
      // Tocarla o arrastrarla no mueve la hoja que está debajo.
      <div className="contents" onPointerDown={(e) => e.stopPropagation()}>
        {v.modo === "elegir" ? (
          <ChoqueDeGuardado
            modo="elegir"
            {...comun}
            alPoner={() => contestar(true)}
            titulo={v.titulo}
            alAbrir={v.alAbrir}
            textoDejar={v.textoDejar}
            textoPoner={v.textoPoner}
          />
        ) : (
          <ChoqueDeGuardado modo="deshacer" {...comun} />
        )}
      </div>
    ) : null;
  return { guardar, deshacer, tarjeta };
}
