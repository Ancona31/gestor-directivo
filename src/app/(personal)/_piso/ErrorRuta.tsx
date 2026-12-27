"use client";

import { useEffect } from "react";
import { useSinMarco } from "@/componentes/navegacion/estado-del-marco";
import { Boton, EstadoVacio } from "@/componentes/ui";
import { avisarVersionNueva, esClienteDesactualizado } from "@/lib/navegacion/version-nueva";

/** Falla inesperada de una pantalla del piso: mensaje sobrio y reintento del segmento. */
export function ErrorRuta({ error, retry }: { error: unknown; retry: () => void }) {
  // Ocupa todo: sin las barras del layout mientras se ve.
  useSinMarco();
  useEffect(() => {
    console.error(error);
    // Cliente de un despliegue anterior: reintentar no lo arregla; se avisa y se recarga.
    if (esClienteDesactualizado(error)) avisarVersionNueva();
  }, [error]);
  return (
    <main
      data-ambiente="clinico"
      className="lienzo-ambiente flex min-h-dvh flex-col justify-center"
    >
      <EstadoVacio
        icono="atencion"
        titulo="Algo falló al mostrar esta pantalla"
        descripcion="Si estabas guardando algo, no sabemos si se guardó; revísalo antes de repetir. Si sigue, avisa al jefe de servicio."
        accion={
          <Boton icono="deshacer" onClick={retry}>
            Reintentar
          </Boton>
        }
      />
    </main>
  );
}
