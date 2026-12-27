import type { NextConfig } from "next";

/**
 * Identidad de esta compilación (fallas de fondo del 6 dic, punto 4: versión vieja abierta).
 * - `deploymentId`: en Vercel, el id del despliegue. Next lo usa contra el desfase de versión
 *   (node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/deploymentId.md):
 *   pone ?dpl= en los fragmentos, manda x-deployment-id en navegaciones y acciones, y si el
 *   servidor es de otro despliegue hace navegación completa en vez de una del cliente. Si Vercel
 *   ya da NEXT_DEPLOYMENT_ID (Skew Protection encendida), manda ese: Next exige que coincidan.
 *   Fuera de Vercel (local, CI) no hay ninguno y queda sin definir, como antes.
 * - `VERSION_APP`: la misma identidad, incrustada en el JavaScript del cliente y del servidor.
 *   El cliente la compara con /api/version para recargar solo en un momento seguro
 *   (src/app/AvisoVersionNueva.tsx). Sin secretos: un id de despliegue o de commit.
 */
const ID_DESPLIEGUE =
  process.env.NEXT_DEPLOYMENT_ID || process.env.VERCEL_DEPLOYMENT_ID || undefined;
const VERSION_APP = ID_DESPLIEGUE ?? process.env.VERCEL_GIT_COMMIT_SHA ?? "local";

const nextConfig: NextConfig = {
  deploymentId: ID_DESPLIEGUE,
  env: {
    VERSION_APP,
    // Una pantalla sin la zona del hospital falla a la vista, salvo en producción
    // (src/componentes/RelojDelHospital.tsx).
    FALTA_ZONA: process.env.VERCEL_ENV === "production" ? "tolerar" : "fallar",
  },
  cacheComponents: true,
  partialPrefetching: true,
  // Las rutas de PDF leen la tipografía Inter del disco (src/lib/pdf/tipografia.ts).
  outputFileTracingIncludes: {
    "/api/pdf/**": ["./src/lib/pdf/fuentes/*.otf"],
  },
  // «Pendientes más antiguos» se mudó del tablero del jefe a Resumen de piso (2 dic, punto 31):
  // la ruta anterior lleva a la nueva, con su filtro (la consulta pasa sola), sin romper enlaces.
  async redirects() {
    return [
      { source: "/jefatura/pendientes", destination: "/hoy/pendientes", permanent: false },
      // Configuración en siete partes (propuesta configuracion-organizacion, entrega 1): la de
      // antes lleva a la nueva. Las pantallas de /jefatura/* siguen en su ruta.
      { source: "/jefatura/configuracion", destination: "/configuracion", permanent: false },
      // Entrega 2A: Dispositivos es la pestaña Equipos de Personas y acceso, y los ajustes del
      // quirófano viven en Configuración › Quirófano (las personas de la colegiada, en Personas y
      // acceso › Colegiada). Las demás pantallas de /jefatura/* siguen en su ruta; las vigencias de
      // solo lectura del médico de base, también (su página manda al jefe a la nueva).
      {
        source: "/jefatura/dispositivos",
        destination: "/configuracion/personas/equipos",
        permanent: false,
      },
      // Pedido 120: las guardias de los residentes viven en Personas y acceso › Residentes.
      {
        source: "/jefatura/guardias",
        destination: "/configuracion/personas/residentes/guardias",
        permanent: false,
      },
      {
        source: "/configuracion/piso/guardias/residentes",
        destination: "/configuracion/personas/residentes/guardias",
        permanent: false,
      },
      // Material de osteosíntesis vive en Configuración › Material.
      {
        source: "/jefatura/material/:seccion(proveedores|claves|sistemas)",
        destination: "/configuracion/material/:seccion",
        permanent: false,
      },
      { source: "/jefatura/material", destination: "/configuracion/material", permanent: false },
      {
        source: "/quirofano/configuracion",
        destination: "/configuracion/quirofano/salas",
        permanent: false,
      },
      {
        source: "/quirofano/configuracion/:grupo(servicios|festivos|colegiada)",
        destination: "/configuracion/quirofano/:grupo",
        permanent: false,
      },
      // S5 (Mi servicio por bloques): «Salas y turnos del quirófano» se volvió «Salas y horario»
      // (misma dirección, una sola configuración de salas). Las direcciones de antes de sus partes
      // —salas, turnos, semana tipo, excepciones— llevan ahí.
      {
        source: "/quirofano/configuracion/:parte(salas|turnos|semana-tipo|excepciones)",
        destination: "/configuracion/quirofano/salas",
        permanent: false,
      },
      {
        source: "/configuracion/quirofano/:parte(turnos|horario|salas-y-turnos|salas-y-horario)",
        destination: "/configuracion/quirofano/salas",
        permanent: false,
      },
      // Correcciones (19-dic): «Mesa de la colegiada» y «Junta colegiada» son un solo grupo.
      {
        source: "/configuracion/quirofano/mesa",
        destination: "/configuracion/quirofano/colegiada",
        permanent: false,
      },
      {
        source: "/quirofano/configuracion/personas",
        destination: "/configuracion/personas/colegiada",
        permanent: false,
      },
      // Mesa de la colegiada (integración): todo vive dentro de la mesa. Las direcciones de prueba
      // de cada pieza llevan a ella (la consulta, p. ej. ?semana=, pasa sola).
      { source: "/colegiada/mesa", destination: "/colegiada/tablero", permanent: false },
      { source: "/colegiada/autorizar", destination: "/colegiada/tablero", permanent: false },
      {
        source: "/quirofano/colegiada/junta",
        destination: "/quirofano/colegiada",
        permanent: false,
      },
      {
        source: "/quirofano/colegiada/compromisos",
        destination: "/quirofano/colegiada?vista=compromisos",
        permanent: false,
      },
    ];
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
