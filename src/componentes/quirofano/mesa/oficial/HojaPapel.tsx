"use client";

import { useState } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { Icono } from "@/componentes/ui";
import {
  alcancesOficial,
  archivoOficial,
  diaMes,
  rangoDias,
  type AlcanceOficial,
  type LecturaOficial,
} from "@/lib/dominio/quirofano/mesa/oficial";
import { rutaPapel } from "./papel";

export interface PedidoPapel {
  titulo: string;
  dias: string[];
  version?: number | null;
  /** Se acaba de liberar: abre solo el diálogo de impresión. */
  solo?: boolean;
  /** Al cerrar la hoja (tras liberar: la de compartir el enlace del día). */
  alCerrar?: () => void;
  /** Deja elegir día, jornada acumulada o semana; el alcance con que abre. */
  elegir?: AlcanceOficial;
}

/**
 * El papel con su «Imprimir»: lo recién liberado, una versión, o lo que se elija (un día, la jornada
 * acumulada o la semana). Lo que no se ha liberado sale como borrador, y lo dice antes de imprimir.
 */
export function HojaPapel({
  pedido,
  lectura,
  fecha,
}: {
  pedido: PedidoPapel;
  lectura: LecturaOficial;
  fecha: string;
}) {
  const alcances = alcancesOficial(lectura, fecha);
  const [alcance, setAlcance] = useState(pedido.elegir ?? "dia");
  const elegido = alcances.find((a) => a.alcance === alcance) ?? alcances[0];
  const dias = pedido.elegir ? elegido.dias : pedido.dias;
  const de = (f: string) => lectura.dias.find((d) => d.fecha === f);
  const borrador = dias.filter((f) => !de(f)?.versiones.length);
  const cambiados = pedido.version ? [] : dias.filter((f) => de(f)?.cambios.length);
  return (
    <HojaImprimirPDF
      abrirAlMontar
      imprimirAlAbrir={pedido.solo}
      alCerrar={pedido.alCerrar}
      ruta={rutaPapel(dias, { version: pedido.version })}
      titulo={pedido.titulo}
      orientacion="horizontal"
      sujeto="La programación"
      tituloVista="Vista previa de la programación oficial"
      archivo={archivoOficial(dias, pedido.version)}
      errorGenerico="No se pudo generar la programación. Vuelve a intentarlo."
      datosBoton={{ "data-imprimir-oficial": "" }}
      datosVista={{ "data-papel-oficial": dias.join(",") }}
      descripcion={
        <span className="po-papel">
          {pedido.elegir ? (
            <span className="po-op" role="group" aria-label="Qué imprimir">
              {alcances.map((a) => (
                <button
                  key={a.alcance}
                  type="button"
                  aria-pressed={a.alcance === elegido.alcance}
                  onClick={() => setAlcance(a.alcance)}
                  data-alcance={a.alcance}
                >
                  <span>
                    <b>{a.titulo}</b>
                    {a.dias.length > 1 ? <small>{rangoDias(a.dias)}</small> : null}
                  </span>
                  {a.alcance === elegido.alcance ? <Icono nombre="cheque" tamano={18} /> : null}
                </button>
              ))}
            </span>
          ) : null}
          {borrador.length ? (
            <span className="po-paq" data-salen-borrador="">
              <b>{borrador.length === 1 ? "Sale" : "Salen"} como borrador:</b>{" "}
              {borrador.map(diaMes).join(", ")}
            </span>
          ) : null}
          {cambiados.length ? (
            <span className="po-paq" data-tono="naranja">
              {cambiados.map(diaMes).join(", ")}: sale la versión liberada, sin los cambios.
            </span>
          ) : null}
        </span>
      }
    />
  );
}
