"use client";

import { useCallback, useState, useTransition } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import type { Resultado } from "../acciones";
import { guardarAccion } from "@/lib/navegacion/acciones";

interface Hecho {
  mensaje: string;
  deshacer?: () => Promise<Resultado<unknown>>;
}

/**
 * Un cambio cualquiera, para guardarAccion. No se sabe si repetirlo es seguro (hay altas y hay
 * cambios con versión): si se pierde la respuesta, se ofrece actualizar y revisar.
 */
const cambio = <T,>(accion: () => Promise<Resultado<T>>) => ({
  nombre: "Guardar el cambio",
  accion,
  args: (): [] => [],
  datos: crypto.randomUUID(),
  repetible: false,
});

/**
 * Estado común de los cambios de la jefatura: guarda en el servidor, avisa qué se guardó y
 * ofrece deshacer (un toque), o muestra el error sin perder lo que había.
 */
export function useCambios() {
  const [hecho, setHecho] = useState<Hecho | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  const guardar = useCallback(
    <T,>(
      accion: () => Promise<Resultado<T>>,
      alGuardar: (valor: T) => Hecho | null,
      alTerminar?: (ok: boolean) => void,
    ) => {
      setError(null);
      guardarAccion(
        iniciar,
        cambio(accion),
        (r) => {
          if (r.ok) {
            setHecho(alGuardar(r.valor));
            alTerminar?.(true);
          } else {
            setHecho(null);
            setError(r.error);
            alTerminar?.(false);
          }
        },
        () => {
          setHecho(null);
          alTerminar?.(false);
        },
      );
    },
    [],
  );

  const deshacer = useCallback(() => {
    const h = hecho;
    if (!h?.deshacer) return;
    setError(null);
    guardarAccion(iniciar, cambio(h.deshacer), (r) => {
      if (r.ok) setHecho({ mensaje: "Se deshizo el cambio." });
      else setError(r.error);
    });
  }, [hecho]);

  const avisos =
    error || hecho ? (
      <div className="flex flex-col gap-2">
        {error ? (
          <Aviso tono="error" titulo="No se guardó" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        {hecho ? (
          <Aviso
            tono="exito"
            anunciar="cortes"
            accion={
              hecho.deshacer ? (
                <Boton variante="tintado" tamano="compacto" onClick={deshacer} cargando={ocupado}>
                  Deshacer
                </Boton>
              ) : undefined
            }
          >
            {hecho.mensaje}
          </Aviso>
        ) : null}
      </div>
    ) : null;

  return { guardar, ocupado, avisos, error, limpiar: () => (setHecho(null), setError(null)) };
}
