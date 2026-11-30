"use client";

import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useEffect, useState } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import {
  CLAVE_ULTIMA_RECARGA,
  esClienteDesactualizado,
  EVENTO_VERSION_NUEVA,
  puedeRecargarSola,
} from "@/lib/navegacion/version-nueva";

/** Lo que se ve antes de recargar: lo justo para que el aviso se lea. */
const ESPERA_ANTES_DE_RECARGAR_MS = 1_200;

function leerUltimaRecarga(): number | null {
  try {
    const v = sessionStorage.getItem(CLAVE_ULTIMA_RECARGA);
    return v === null ? null : Number(v);
  } catch {
    return null;
  }
}

/**
 * Cliente desactualizado (la PWA quedó abierta durante un despliegue): en vez de dejar la
 * interfaz muda (acción inexistente, fragmento 404), avisa "Hay una versión nueva" y recarga.
 * Si ya recargó hace poco por lo mismo, no entra en ciclo: deja el aviso con "Recargar".
 * Escucha los errores sin atrapar de la ventana y el evento que lanzan los límites de error.
 */
export function AvisoVersionNueva() {
  const [estado, setEstado] = useState<null | "recargando" | "manual">(null);

  useEffect(() => {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const atender = () => {
      if (temporizador) return;
      const ahora = Date.now();
      if (!puedeRecargarSola(leerUltimaRecarga(), ahora)) {
        setEstado("manual");
        return;
      }
      setEstado("recargando");
      temporizador = setTimeout(() => {
        try {
          sessionStorage.setItem(CLAVE_ULTIMA_RECARGA, String(Date.now()));
        } catch {
          /* Sin almacenamiento: recarga igual (a lo sumo, una vez más). */
        }
        window.location.reload();
      }, ESPERA_ANTES_DE_RECARGAR_MS);
    };
    const revisar = (error: unknown) => {
      if (unstable_isUnrecognizedActionError(error) || esClienteDesactualizado(error)) atender();
    };
    const alError = (e: ErrorEvent) => revisar(e.error);
    const alRechazo = (e: PromiseRejectionEvent) => revisar(e.reason);
    window.addEventListener("error", alError);
    window.addEventListener("unhandledrejection", alRechazo);
    window.addEventListener(EVENTO_VERSION_NUEVA, atender);
    return () => {
      window.removeEventListener("error", alError);
      window.removeEventListener("unhandledrejection", alRechazo);
      window.removeEventListener(EVENTO_VERSION_NUEVA, atender);
      clearTimeout(temporizador);
    };
  }, []);

  if (!estado) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex justify-center px-4">
      <div
        data-version-nueva={estado}
        className="pointer-events-auto w-full max-w-sm rounded-grupo shadow-lg"
      >
        <Aviso
          tono="info"
          anunciar="cortes"
          titulo="Hay una versión nueva de la app"
          accion={
            estado === "manual" ? (
              <Boton icono="deshacer" onClick={() => window.location.reload()}>
                Recargar
              </Boton>
            ) : undefined
          }
        >
          {estado === "recargando"
            ? "Recargando para traerla. No se perdió nada guardado."
            : "Recarga para seguir. No se perdió nada guardado."}
        </Aviso>
      </div>
    </div>
  );
}
