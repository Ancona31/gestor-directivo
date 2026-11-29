import type { ReactNode } from "react";
import { VigiladorSesion } from "./_acceso/VigiladorSesion";

/**
 * Todas las pantallas del personal (y la jefatura) pasan por aquí solo para el vigilante del
 * bloqueo por inactividad y el botón "Terminar" de la computadora del piso (0080). No pinta nada
 * más ni lee datos: cada pantalla sigue siendo dueña de su marco.
 */
export default function LayoutPersonal({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <VigiladorSesion />
    </>
  );
}
