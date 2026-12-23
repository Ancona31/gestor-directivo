"use client";

import { useEffect, useRef, useState } from "react";
import { Boton, Esqueleto } from "@/componentes/ui";
import { dibujarHojas, liberarHojas, type HojaDibujada } from "@/componentes/impresion/pdf";
import { rutaPapel } from "./papel";

/**
 * Las hojas del día tal como salen (el mismo PDF que se imprime, dibujado): un toque las amplía. Se
 * vuelven a pedir cuando cambia `huella` (otra versión, un anestesiólogo, un cambio en el borrador).
 */
export function HojasEnPantalla({
  fecha,
  huella,
  alAmpliar,
}: {
  fecha: string;
  huella: string;
  alAmpliar: () => void;
}) {
  const [hojas, setHojas] = useState<{ de: string; lista: HojaDibujada[] } | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const vigentes = useRef<HojaDibujada[]>([]);
  const pedido = `${fecha}|${huella}|${vuelta}`;

  useEffect(() => {
    const control = new AbortController();
    void (async () => {
      try {
        const r = await fetch(rutaPapel([fecha], { ver: true }), {
          signal: control.signal,
          cache: "no-store",
        });
        if (!r.ok) throw new Error();
        const lista = await dibujarHojas(await r.blob(), {
          ppp: 130,
          maxLado: 1800,
          senal: control.signal,
        });
        if (control.signal.aborted) return liberarHojas(lista);
        const antes = vigentes.current;
        vigentes.current = lista;
        setHojas({ de: fecha, lista });
        setFallo(null);
        liberarHojas(antes);
      } catch {
        if (!control.signal.aborted) setFallo(pedido);
      }
    })();
    return () => control.abort();
  }, [fecha, pedido]);
  useEffect(
    () => () => {
      liberarHojas(vigentes.current);
      vigentes.current = [];
    },
    [],
  );

  if (fallo === pedido)
    return (
      <div className="po-hojas-fallo" role="alert">
        <p>No se pudo mostrar la hoja.</p>
        <Boton variante="gris" tamano="compacto" onClick={() => setVuelta((n) => n + 1)}>
          Reintentar
        </Boton>
      </div>
    );
  // Otro día: no se deja a la vista la hoja del anterior.
  if (!hojas || hojas.de !== fecha)
    return <Esqueleto forma="bloque" className="aspect-[792/612] w-full" etiqueta="La hoja" />;
  return (
    <div className="po-hojas" data-hojas-oficial={hojas.lista.length}>
      {hojas.lista.map((h, i) => (
        <button
          key={h.url}
          type="button"
          onClick={alAmpliar}
          aria-label={`Ampliar la hoja ${i + 1} de ${hojas.lista.length}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen local (URL de objeto) */}
          <img
            src={h.url}
            alt=""
            draggable={false}
            style={{ aspectRatio: `${h.anchoPt} / ${h.altoPt}` }}
          />
        </button>
      ))}
    </div>
  );
}
