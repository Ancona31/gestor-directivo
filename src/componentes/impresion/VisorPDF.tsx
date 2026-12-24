"use client";

import { useEffect, useRef, useState } from "react";
import { clases, Icono, IndicadorActividad } from "@/componentes/ui";
import { dibujarHojas, liberarHojas, type HojaDibujada } from "./pdf";

/**
 * Vista previa de un PDF con TODAS sus hojas, una debajo de otra (desplazamiento vertical que se
 * detiene en cada hoja) y «Hoja 2 de 5» encima. Igual en el teléfono y en el escritorio: las hojas
 * se dibujan como imágenes con pdf.js local (Safari de iOS solo pinta la primera hoja de un PDF en
 * un <iframe>). Mientras llega otra versión del PDF (cambio de opciones), la anterior se atenúa.
 */
export function VisorPDF({
  documento,
  cargando,
  titulo,
  orientacion,
  className,
  alTerminar,
  cederA,
}: {
  documento: Blob | null;
  /** Se está pidiendo otro PDF al servidor. */
  cargando: boolean;
  titulo: string;
  /** Proporción del hueco mientras no hay hojas. */
  orientacion: "horizontal" | "vertical";
  className?: string;
  /** Terminó de dibujar este documento (o no se pudo): ya no ocupa el procesador. */
  alTerminar?: (documento: Blob) => void;
  /** Mientras haya algo más urgente (las hojas para el papel), la vista previa espera. */
  cederA?: () => Promise<unknown> | null;
}) {
  const deQuienLlama = useRef({ alTerminar, cederA });
  useEffect(() => {
    deQuienLlama.current = { alTerminar, cederA };
  }, [alTerminar, cederA]);
  const [hojas, setHojas] = useState<HojaDibujada[]>([]);
  const [dibujando, setDibujando] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [actual, setActual] = useState(1);
  const [urlDocumento, setUrlDocumento] = useState<string | null>(null);
  const vigentes = useRef<HojaDibujada[]>([]);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!documento) return;
    const control = new AbortController();
    const url = URL.createObjectURL(documento);
    const previas = vigentes.current;
    const nuevas: HojaDibujada[] = [];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- el PDF cambió: se dibuja de nuevo
    setDibujando(true);
    setFallo(false);
    setUrlDocumento(url);
    dibujarHojas(documento, {
      ppp: 130,
      maxLado: 1800,
      senal: control.signal,
      cederA: () => deQuienLlama.current.cederA?.() ?? null,
      alHoja: (i, hoja) => {
        nuevas[i] = hoja;
        // La primera vez se ven conforme llegan; después se cambian todas juntas (sin mezclar).
        if (previas.length === 0) setHojas([...nuevas]);
      },
    })
      .then((listas) => {
        if (control.signal.aborted) return;
        vigentes.current = listas;
        setHojas(listas);
        liberarHojas(previas.filter((h) => !listas.includes(h)));
        setActual(1);
        caja.current?.scrollTo({ top: 0 });
      })
      .catch(() => {
        liberarHojas(nuevas);
        if (control.signal.aborted) return;
        setFallo(true);
      })
      .finally(() => {
        if (control.signal.aborted) return;
        setDibujando(false);
        deQuienLlama.current.alTerminar?.(documento);
      });
    return () => {
      control.abort();
      URL.revokeObjectURL(url);
    };
  }, [documento]);

  useEffect(
    () => () => {
      liberarHojas(vigentes.current);
      vigentes.current = [];
    },
    [],
  );

  const alDesplazar = () => {
    const c = caja.current;
    if (!c || hojas.length < 2) return;
    const medio = c.scrollTop + c.clientHeight / 2;
    let n = 1;
    for (const [i, el] of Array.from(
      c.querySelectorAll<HTMLElement>("[data-hoja-previa]"),
    ).entries())
      if (el.offsetTop <= medio) n = i + 1;
    setActual(n);
  };

  const ocupado = cargando || (dibujando && hojas.length > 0);
  const proporcion = orientacion === "horizontal" ? "aspect-[792/612]" : "aspect-[612/792]";

  return (
    <div
      className={clases(
        "relative min-h-0 overflow-hidden rounded-[14px] bg-relleno esquina-continua",
        proporcion,
        "lg:aspect-auto lg:h-full",
        className,
      )}
      aria-busy={cargando || dibujando || undefined}
      data-visor-pdf=""
    >
      {fallo ? (
        <div className="flex h-full flex-col items-center justify-center gap-1.5 px-6 text-center text-subencabezado text-texto-secundario">
          <Icono nombre="imprimir" tamano={28} />
          <p>No se pudo mostrar la vista previa en esta pantalla.</p>
          {urlDocumento ? (
            <a href={urlDocumento} target="_blank" className="font-semibold text-acento underline">
              Abrir el documento
            </a>
          ) : null}
        </div>
      ) : (
        <div
          ref={caja}
          onScroll={alDesplazar}
          data-desplazable=""
          role="region"
          aria-label={titulo}
          tabIndex={0}
          data-hojas-previa={hojas.length || undefined}
          className={clases(
            "absolute inset-0 snap-y snap-proximity overflow-y-auto overscroll-contain p-2.5",
            "flex flex-col gap-2.5 transition-opacity duration-150 motion-reduce:transition-none",
            "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco",
            ocupado && "opacity-45",
          )}
        >
          {hojas.map((h, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- imagen local (URL de objeto)
            <img
              key={h.url}
              src={h.url}
              alt={`Hoja ${i + 1} de ${hojas.length}`}
              data-hoja-previa={i + 1}
              draggable={false}
              style={{ aspectRatio: `${h.anchoPt} / ${h.altoPt}` }}
              className="block w-full shrink-0 snap-start rounded-[4px] bg-white shadow-tarjeta"
            />
          ))}
        </div>
      )}
      {hojas.length > 1 && !fallo ? (
        <span
          className="vidrio vidrio-barra texto-sobre-vidrio pointer-events-none absolute right-3 bottom-3 rounded-full px-3 py-1 text-pie font-semibold tabular-nums"
          aria-hidden="true"
          data-hoja-actual=""
        >
          Hoja {actual} de {hojas.length}
        </span>
      ) : null}
      {cargando || (dibujando && hojas.length === 0) ? (
        <div
          role="status"
          className="absolute inset-0 flex items-center justify-center text-subencabezado text-texto-secundario"
        >
          <span className="vidrio vidrio-barra inline-flex items-center gap-2 rounded-full px-3.5 py-2">
            <IndicadorActividad />
            Generando la vista previa…
          </span>
        </div>
      ) : null}
    </div>
  );
}
