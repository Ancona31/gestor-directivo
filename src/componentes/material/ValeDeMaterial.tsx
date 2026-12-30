"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { CABECERA_DEL_VALE } from "@/lib/material/pedido";

/** Sin en vivo, cada cuánto se revisa que el vale siga a nombre de quien toca, con la hoja abierta. */
const REVISAR_MS = 10_000;
const personaDe = (c: Headers) => c.get(CABECERA_DEL_VALE) || null;

/**
 * La solicitud de un pedido en papel (su vale): vista previa y un botón para imprimirla. Si con ella abierta cambia el
 * médico a cuyo nombre sale, se vuelve a generar sola y lo dice (1516). Se abre al montarse.
 */
export function ValeDeMaterial({
  ruta,
  paciente,
  imprimirAlAbrir,
  cambios,
  otraPersona,
  alImprimir,
}: {
  /** `rutaDelVale(destino)`. */
  ruta: string;
  paciente: string;
  /** Con ella lista, abre la impresión (en computadora). */
  imprimirAlAbrir?: boolean;
  /** Cambia cuando algo cambió en el servicio: se revisa enseguida. */
  cambios?: number;
  /** Si el vale ya no sale a nombre de esa persona, a nombre de quién. null: sigue igual, o no se pudo saber. */
  otraPersona: (enElPapel: string | null) => Promise<{ ahora: string } | null>;
  /** Salió: se compartió o se abrió el diálogo de impresión. `enElPapel`: a nombre de quién salió. */
  alImprimir: (enElPapel: string | null) => void;
}) {
  /** La hoja que se ve; null: aún no llega, ya salió o se cerró. */
  const [mostrada, setMostrada] = useState<{ persona: string | null } | null>(null);
  const [cambio, setCambio] = useState<{ vez: number; ahora: string } | null>(null);
  const preguntar = useRef(otraPersona);
  useEffect(() => {
    preguntar.current = otraPersona;
  });
  const alMostrar = useCallback((c: Headers) => setMostrada({ persona: personaDe(c) }), []);

  useEffect(() => {
    if (!mostrada) return;
    let vigente = true;
    const revisar = async () => {
      if (document.visibilityState !== "visible") return;
      const otra = await preguntar.current(mostrada.persona);
      if (!vigente || !otra) return;
      setMostrada(null);
      setCambio((c) => ({ vez: (c?.vez ?? 0) + 1, ahora: otra.ahora }));
    };
    void revisar();
    const cada = setInterval(() => void revisar(), REVISAR_MS);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      vigente = false;
      clearInterval(cada);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, [mostrada, cambios]);

  return (
    <HojaImprimirPDF
      ruta={ruta}
      titulo="Solicitud de material"
      descripcion={
        <>
          {`${paciente}. Una por paciente, con sus opciones en orden.`}
          <span role="status">
            {cambio ? (
              <strong className="mt-2 block font-semibold text-texto" data-vale-cambio="">
                {cambio.ahora
                  ? `Cambió el médico: ahora sale a nombre de ${cambio.ahora}.`
                  : "Cambió el médico: ahora sale sin nombre."}
              </strong>
            ) : null}
          </span>
        </>
      }
      orientacion="vertical"
      sujeto="El documento"
      tituloVista="Solicitud de material"
      archivo="vale-material.pdf"
      errorGenerico="No se pudo generar la solicitud. Vuelve a intentarlo."
      abrirAlMontar
      imprimirAlAbrir={imprimirAlAbrir}
      alDia={cambio?.vez}
      alMostrar={alMostrar}
      alCerrar={() => setMostrada(null)}
      alImprimir={(c) => {
        // Ya salió: no se regenera con el diálogo de impresión abierto.
        setMostrada(null);
        alImprimir(personaDe(c));
      }}
    />
  );
}
