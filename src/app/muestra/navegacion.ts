import type { DestinoNavegacion } from "@/componentes/ui";
import { NOMBRE_PRODUCTO } from "@/lib/marca";

/** Navegación de la muestra del sistema de diseño (datos ficticios). */
export const destinosMuestra: DestinoNavegacion[] = [
  { href: "/muestra/censo", etiqueta: "Censo", icono: "lista", seccion: "Servicio", color: "azul" },
  {
    href: "/muestra/ingreso",
    etiqueta: "Ingreso",
    icono: "persona-mas",
    transicion: "presentar",
    seccion: "Servicio",
    color: "verde",
  },
  {
    href: "/muestra/ajustes",
    etiqueta: "Ajustes",
    icono: "ajustes",
    seccion: "Jefatura",
    color: "gris",
  },
  {
    href: "/muestra",
    etiqueta: "Galería",
    icono: "cuadricula",
    seccion: "Sistema de diseño",
    color: "indigo",
  },
];

export const NOMBRE_APP = NOMBRE_PRODUCTO;
