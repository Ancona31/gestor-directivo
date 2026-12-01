"use client";

import { useRef, useState } from "react";
import { clases, Icono, Popover } from "@/componentes/ui";

/**
 * Aviso «Datos de prueba» en la barra del teléfono (decisión del dueño, 1 dic): solo el ícono (el
 * triángulo), sin texto, para que el título quepa; al tocarlo dice «Datos de prueba». En escritorio
 * el aviso con texto vive en la barra lateral.
 */
export function AvisoDatosPrueba({ className }: { className?: string }) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-label="Datos de prueba"
        aria-expanded={abierto}
        data-aviso-prueba=""
        onClick={() => setAbierto((a) => !a)}
        className={clases(
          "inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-amarillo-suave text-amarillo-texto",
          className,
        )}
      >
        <Icono nombre="atencion" tamano={15} grosor={2.4} />
      </button>
      <Popover
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        ancla={boton}
        ancho={200}
        role="status"
        className="rounded-[0.875rem] px-3 py-2"
      >
        <p className="text-pie font-semibold text-texto">Datos de prueba</p>
        <p className="mt-0.5 text-leyenda text-texto-secundario">
          Todos los pacientes son ficticios.
        </p>
      </Popover>
    </>
  );
}
