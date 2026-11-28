import type { DestinoNavegacion } from "@/componentes/ui";

/** Navegación de la muestra del sistema de diseño (datos ficticios). */
export const destinosMuestra: DestinoNavegacion[] = [
  { href: "/muestra/censo", etiqueta: "Censo", icono: "lista" },
  { href: "/muestra/ingreso", etiqueta: "Ingreso", icono: "persona-mas", transicion: "presentar" },
  { href: "/muestra/ajustes", etiqueta: "Ajustes", icono: "ajustes" },
  { href: "/muestra", etiqueta: "Galería", icono: "cuadricula" },
];

export const NOMBRE_APP = "Gestor Directivo";
