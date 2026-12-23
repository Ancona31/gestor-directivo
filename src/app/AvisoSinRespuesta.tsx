"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Aviso, Boton } from "@/componentes/ui";
import { RUTA_VERSION } from "@/lib/navegacion/version-nueva";
import {
  alCambiarSinRespuesta,
  descartarSinRespuesta,
  enviosSinRespuesta,
  sinEnviosEnElServidor,
} from "@/lib/navegacion/acciones";

/** El <dialog> modal de más arriba que no se está cerrando: fuera de él nada se puede tocar. */
function dialogoDeArriba(): Element | null {
  const abiertos = document.querySelectorAll("dialog[open]:not([data-cerrando]):not([inert])");
  return abiertos[abiertos.length - 1] ?? null;
}

/**
 * «No sabemos si se guardó»: se perdió la respuesta de algo que se guardaba (guardarAccion). No se
 * quita solo: se va al conocer el resultado o cuando la persona lo cierra. Se pinta dentro de la
 * hoja que esté abierta, sin cerrarla: lo escrito sigue ahí.
 */
export function AvisoSinRespuesta() {
  const router = useRouter();
  const envios = useSyncExternalStore(
    alCambiarSinRespuesta,
    enviosSinRespuesta,
    sinEnviosEnElServidor,
  );
  const envio = envios.at(-1) ?? null;
  const hay = envio !== null;
  const [destino, setDestino] = useState<Element | null>(null);
  const [revisando, setRevisando] = useState(false);
  const [sinConexion, setSinConexion] = useState(false);

  useEffect(() => {
    if (!hay) return;
    const buscar = () => setDestino(dialogoDeArriba() ?? document.body);
    buscar();
    const observador = new MutationObserver(buscar);
    observador.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open", "inert", "data-cerrando"],
    });
    return () => observador.disconnect();
  }, [hay]);

  if (!envio || !destino) return null;

  /** Primero se comprueba que hay conexión: sin ella, pedir datos frescos sacaría de la pantalla. */
  async function actualizar(id: string) {
    setRevisando(true);
    const responde = await fetch(RUTA_VERSION, { cache: "no-store", credentials: "omit" })
      .then((r) => r.ok)
      .catch(() => false);
    setRevisando(false);
    setSinConexion(!responde);
    if (!responde) return;
    descartarSinRespuesta(id);
    router.refresh();
  }

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--zona-superior)+0.75rem)] z-[60] flex flex-col items-center px-4">
      <div
        data-sin-respuesta={envio.nombre}
        className="pointer-events-auto w-full max-w-sm rounded-grupo shadow-lg"
      >
        <Aviso
          tono="atencion"
          anunciar="urgente"
          titulo={envio.sinValor ? "No sabemos si se hizo" : "No sabemos si se guardó"}
          accion={
            <div className="flex flex-wrap gap-2">
              {envio.reintentar ? (
                <Boton tamano="compacto" onClick={envio.reintentar} cargando={envio.enviando}>
                  Reintentar
                </Boton>
              ) : (
                <Boton
                  tamano="compacto"
                  onClick={() => void actualizar(envio.id)}
                  cargando={revisando || envio.enviando}
                >
                  Actualizar y revisar
                </Boton>
              )}
              <Boton
                variante="plano"
                tamano="compacto"
                onClick={() => descartarSinRespuesta(envio.id)}
              >
                Cerrar
              </Boton>
            </div>
          }
        >
          {envio.nombre}: no llegó la respuesta.{" "}
          {envio.reintentar
            ? envio.sinValor
              ? "Puedes reintentar sin problema."
              : "Si reintentas y ya estaba guardado, no se repite."
            : sinConexion
              ? "Sigue sin haber conexión."
              : "Revísalo antes de repetir."}
        </Aviso>
      </div>
    </div>,
    destino,
  );
}
