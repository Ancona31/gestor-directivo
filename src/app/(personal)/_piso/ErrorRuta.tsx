"use client";

import { useEffect } from "react";
import { Boton, EstadoVacio } from "@/componentes/ui";

/** Falla inesperada de una pantalla del piso: mensaje sobrio y reintento del segmento. */
export function ErrorRuta({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main
      data-ambiente="clinico"
      className="lienzo-ambiente flex min-h-dvh flex-col justify-center"
    >
      <EstadoVacio
        icono="atencion"
        titulo="Algo falló al mostrar esta pantalla"
        descripcion="No se guardó ni se perdió nada. Vuelve a intentarlo; si sigue, avisa al jefe de servicio."
        accion={
          <Boton icono="deshacer" onClick={retry}>
            Reintentar
          </Boton>
        }
      />
    </main>
  );
}
