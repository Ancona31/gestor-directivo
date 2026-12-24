"use client";

import { Boton } from "@/componentes/ui";
import { ErrorRuta } from "./_piso/ErrorRuta";

const PORTADA = "/";

/**
 * Falla inesperada de cualquier pantalla del personal sin aviso propio (jefatura, Quirófano, la
 * colegiada, el proveedor…). Aquí no se sabe de quién es la sesión, así que no se pinta el menú de
 * nadie: además de «Reintentar», la salida es la portada, donde el proxy lleva a cada quien a la
 * suya. Carga completa: no arrastra nada de la pantalla que falló.
 */
export default function ErrorPersonal(props: { error: unknown; retry: () => void }) {
  return (
    <div className="relative">
      <ErrorRuta {...props} />
      <div className="absolute inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] flex justify-center">
        {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- carga completa a propósito */}
        <Boton variante="sutil" onClick={() => window.location.assign(PORTADA)}>
          Ir al inicio
        </Boton>
      </div>
    </div>
  );
}
