import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Las rutas de PDF leen la tipografía Inter del disco (src/lib/pdf/tipografia.ts).
  outputFileTracingIncludes: {
    "/api/pdf/**": ["./src/lib/pdf/fuentes/*.otf"],
  },
  // «Pendientes más antiguos» se mudó del tablero del jefe a Resumen de piso (2 dic, punto 31):
  // la ruta anterior lleva a la nueva, con su filtro (la consulta pasa sola), sin romper enlaces.
  async redirects() {
    return [{ source: "/jefatura/pendientes", destination: "/hoy/pendientes", permanent: false }];
  },
  turbopack: {
    // onnxruntime-web (motor opcional PaddleOCR): la variante sin el runtime empaquetado. Así el
    // build no copia su .wasm de 15 MB a .next/static en cada despliegue; el worker recibe el
    // .wasm ya descargado desde /ocr/ort/ (solo existe si se compila con PaddleOCR) y carga su
    // pegamento .mjs de la misma carpeta (src/lib/cartilla/ocr/paddle/trabajador.ts).
    resolveAlias: {
      "onnxruntime-web/wasm": "./node_modules/onnxruntime-web/dist/ort.wasm.min.mjs",
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
