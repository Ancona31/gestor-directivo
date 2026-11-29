import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Las rutas de PDF leen la tipografía Inter del disco (src/lib/pdf/tipografia.ts).
  outputFileTracingIncludes: {
    "/api/pdf/**": ["./src/lib/pdf/fuentes/*.otf"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
