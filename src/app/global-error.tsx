"use client";

import { useEffect } from "react";
import "./globals.css";

/**
 * Último recurso: falló la envoltura de toda la app (este archivo la reemplaza, con su <html>). Sin
 * piezas de la app, por si la falla viene de una de ellas. «Reintentar» recarga la página completa:
 * también trae la versión nueva si esta pestaña era de una anterior.
 */
export default function ErrorGlobal({ error }: { error: unknown }) {
  useEffect(() => console.error(error), [error]);
  return (
    <html lang="es-MX" className="h-full antialiased">
      <body className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-fondo p-6 text-center">
        <title>Algo falló · Argus</title>
        <h1 className="text-titulo-3 font-bold text-texto">Algo falló al abrir Argus</h1>
        <p className="max-w-sm text-subencabezado text-texto-secundario">
          Vuelve a intentarlo; si sigue, avisa al jefe de servicio.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-3 min-h-11 rounded-full bg-acento-solido px-6 font-semibold text-sobre-acento"
        >
          Reintentar
        </button>
      </body>
    </html>
  );
}
