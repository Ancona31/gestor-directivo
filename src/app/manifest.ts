import type { MetadataRoute } from "next";

/**
 * Manifiesto de la PWA. Solo hace instalable la app; no hay datos sin conexión
 * (decisión del proyecto). Los colores de la barra por tema van en `viewport`
 * del layout (theme-color con media queries); aquí, los del modo claro.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Gestor Directivo",
    short_name: "Gestor",
    description: "Gestión del servicio hospitalario: censo, programación y pendientes.",
    lang: "es-MX",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f2f2f7",
    theme_color: "#f2f2f7",
    categories: ["medical", "productivity"],
    icons: [
      { src: "/iconos/icono-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/iconos/icono-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/iconos/icono-enmascarable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
