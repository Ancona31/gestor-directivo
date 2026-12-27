"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Aviso, Boton, clases } from "@/componentes/ui";
import { useLugarArriba } from "@/componentes/ui/useLugarArriba";
import { RUTA_VERSION } from "@/lib/navegacion/version-nueva";
import {
  alCambiarSinRespuesta,
  descartarSinRespuesta,
  enviosSinRespuesta,
  sinEnviosEnElServidor,
} from "@/lib/navegacion/acciones";

/**
 * «No sabemos si se guardó»: se perdió la respuesta de algo que se guardaba (guardarAccion). No se
 * quita solo: se va al conocer el resultado o cuando la persona lo cierra. Se pinta dentro de la
 * hoja que esté abierta, sin cerrarla: lo escrito sigue ahí.
 *
 * Va abajo, sobre las pestañas y la barra de acciones, como «Falta guardar» (AvisosDeGuardado.tsx), que queda encima:
 * arriba tapaba el nombre del paciente cuya ficha se abriera después. Dentro de una hoja va arriba, porque sus botones
 * están abajo.
 */
export function AvisoSinRespuesta() {
  const router = useRouter();
  const envios = useSyncExternalStore(
    alCambiarSinRespuesta,
    enviosSinRespuesta,
    sinEnviosEnElServidor,
  );
  const envio = envios.at(-1) ?? null;
  const destino = useLugarArriba(envio !== null);
  const [revisando, setRevisando] = useState(false);
  const [sinConexion, setSinConexion] = useState(false);

  const enHoja = destino?.localName === "dialog" && !destino.querySelector("[data-cuerpo-tarjeta]");
  // Cuánto ocupa abajo: «Falta guardar» se pone encima y la pantalla deja lugar al final (globals.css).
  const caja = useRef<HTMLDivElement>(null);
  const abajo = envio !== null && destino !== null && !enHoja;
  useLayoutEffect(() => {
    const el = caja.current;
    if (!abajo || !el) return;
    const raiz = document.documentElement;
    const o = new ResizeObserver(() =>
      raiz.style.setProperty("--alto-sin-respuesta", `${el.offsetHeight + 8}px`),
    );
    o.observe(el);
    return () => {
      o.disconnect();
      raiz.style.removeProperty("--alto-sin-respuesta");
    };
  }, [abajo, destino]);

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
    <div
      ref={caja}
      data-caja-sin-respuesta=""
      className={clases(
        "pointer-events-none fixed inset-x-0 z-[60] flex max-h-(--alto-maximo-sin-respuesta,45dvh) flex-col items-center px-4",
        enHoja
          ? "top-[calc(var(--zona-superior)+0.75rem)]"
          : "bottom-[calc(env(safe-area-inset-bottom)+min(7rem,112px))] in-[dialog]:bottom-[calc(env(safe-area-inset-bottom)+1rem)]",
      )}
    >
      <div
        data-sin-respuesta={envio.nombre}
        data-lugar={enHoja ? "arriba" : "abajo"}
        className="pointer-events-auto w-full max-w-sm overflow-y-auto rounded-grupo shadow-lg"
      >
        <Aviso
          tono="atencion"
          anunciar="urgente"
          // Con letra grande, el texto sigue junto a su ícono y los botones van en su renglón.
          className="[&>div:last-child]:w-full [&>div:nth-child(2)]:basis-20"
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
          {envio.paciente ? (
            <span className="block font-semibold wrap-anywhere text-texto" data-de-quien="">
              {envio.paciente}
            </span>
          ) : null}
          {envio.nombre}: no llegó la respuesta.{" "}
          {envio.detras ? `Tampoco se ha guardado: ${envio.detras}. ` : null}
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
