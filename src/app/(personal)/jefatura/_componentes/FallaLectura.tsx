"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Boton, clases, Icono } from "@/componentes/ui";

/**
 * Una tarjeta del tablero cuya lectura falló (lenta o sin red): lo dice en su lugar y deja
 * reintentar; el resto del tablero sigue a la vista. Reintentar vuelve a leer la página sin
 * recargar la app.
 */
export function FallaLectura({ que, className }: { que: string; className?: string }) {
  const router = useRouter();
  const [cargando, iniciar] = useTransition();
  return (
    <div
      role="status"
      data-falla-tarjeta=""
      className={clases("flex flex-col items-start gap-2 py-1", className)}
    >
      <p className="flex items-start gap-1.5 text-[0.8125rem] text-texto-secundario">
        <Icono
          nombre="atencion"
          tamano={15}
          grosor={2.4}
          className="mt-px shrink-0 text-naranja-texto"
        />
        <span>
          <span className="font-semibold text-texto">No se pudo leer {que}.</span> Tardó demasiado o
          no hubo conexión.
        </span>
      </p>
      <Boton
        variante="tintado"
        tamano="compacto"
        icono="deshacer"
        cargando={cargando}
        onClick={() => iniciar(() => router.refresh())}
      >
        Reintentar
      </Boton>
    </div>
  );
}
