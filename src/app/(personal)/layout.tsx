import { Suspense, type ReactNode } from "react";
import { VigiladorSesion } from "./_acceso/VigiladorSesion";

/**
 * Todas las pantallas del personal (y la jefatura) pasan por aquí solo para el vigilante del
 * bloqueo por inactividad y el botón "Terminar" de la computadora del piso (0080). No pinta nada
 * más ni lee datos: cada pantalla sigue siendo dueña de su marco. El vigilante va en Suspense
 * (usa la ruta, que solo existe al pedir la página) y no tiene contenido de espera.
 */
export default function LayoutPersonal({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <Suspense fallback={null}>
        <VigiladorSesion />
      </Suspense>
    </>
  );
}
