import type { Tono } from "@/componentes/ui";
import type { TonoEstado } from "@/lib/acceso/accesos-jefatura";

/** Tono de la insignia de cada estado (maqueta J: verde, amarillo, naranja, rojo, azul, gris). */
export const TONO_INSIGNIA: Readonly<Record<TonoEstado, Tono>> = {
  verde: "verde",
  amarillo: "amarillo",
  naranja: "naranja",
  rojo: "rojo",
  azul: "acento",
  gris: "gris",
};
