"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { clases, Icono, type NombreIcono } from "@/componentes/ui";

/**
 * Piezas chicas de las pantallas de códigos (maqueta acceso-telegram.html): el encabezado con su
 * ícono, las filas «etiqueta · valor» de los diálogos como lista de ajustes, la caja del código y la
 * cuenta regresiva. Regla de colisiones (Ángel, 10 dic): a 360 px nada se encima ni se recorta; la
 * etiqueta y el valor dan vuelta en lugar de cortarse.
 */

const TONOS_ICONO = {
  verde: "bg-sistema-verde",
  naranja: "bg-sistema-naranja",
  azul: "bg-sistema-azul",
} as const;

/** El ícono grande arriba de un resultado («✓», «!» o el avión de «Enviando…»). */
export function IconoGrande({
  icono,
  tono,
}: {
  icono: NombreIcono;
  tono: keyof typeof TONOS_ICONO;
}) {
  return (
    <span
      aria-hidden="true"
      className={clases(
        "esquina-continua inline-flex size-14 items-center justify-center rounded-[16px] text-white",
        TONOS_ICONO[tono],
      )}
    >
      <Icono nombre={icono} tamano={28} grosor={2.4} />
    </span>
  );
}

/** Encabezado centrado: ícono o avatar, título y su explicación. */
export function Encabezado({
  arriba,
  titulo,
  children,
}: {
  arriba?: ReactNode;
  titulo: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 pt-2 text-center">
      {arriba}
      <h3 className="text-titulo-2 font-bold text-balance text-texto">{titulo}</h3>
      {children ? (
        <p className="max-w-[34ch] text-subencabezado text-balance text-texto-secundario">
          {children}
        </p>
      ) : null}
    </div>
  );
}

/** Grupo de filas «etiqueta · valor» (lista de ajustes). */
export function GrupoValores({ children }: { children: ReactNode }) {
  return (
    <div className="esquina-continua flex min-w-0 flex-col divide-y divide-separador overflow-hidden rounded-grupo bg-superficie">
      {children}
    </div>
  );
}

/** «Sirve para · Crear un PIN nuevo». Si no caben en un renglón, el valor baja y da vuelta. */
export function FilaValor({ etiqueta, valor }: { etiqueta: string; valor: ReactNode }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-4 py-2.5">
      <span className="text-cuerpo text-texto">{etiqueta}</span>
      <span className="ml-auto text-right text-cuerpo text-texto-secundario tabular-nums">
        {valor}
      </span>
    </div>
  );
}

/** El código en grande, para dictarlo o enseñarlo («7304 1952»). */
export function CajaCodigo({ codigo }: { codigo: string }) {
  return (
    <div
      data-codigo-pin=""
      aria-label={`Código ${codigo.replace(/\s/g, "").split("").join(" ")}`}
      className="esquina-continua rounded-2xl bg-superficie px-2 py-[18px] text-center font-mono text-[2.375rem] leading-none font-bold tracking-[0.08em] text-texto min-[400px]:text-[2.75rem]"
    >
      {codigo}
    </div>
  );
}

/** Segundos que faltan para `hasta`, al segundo. */
export function useSegundosHasta(hasta: string | null): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!hasta) return;
    const t = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [hasta]);
  return hasta ? Math.max(0, Math.round((Date.parse(hasta) - ahora) / 1000)) : 0;
}

/** «Vence en 9:41» (o «Este código ya venció.»). */
export function CuentaRegresiva({ hasta }: { hasta: string }) {
  const resta = useSegundosHasta(hasta);
  return (
    <p className="text-center text-subencabezado text-texto-secundario" aria-live="off">
      {resta > 0 ? (
        <>
          Vence en{" "}
          <b className="font-redondeada text-cuerpo font-bold text-texto tabular-nums">
            {Math.floor(resta / 60)}:{String(resta % 60).padStart(2, "0")}
          </b>
        </>
      ) : (
        "Este código ya venció."
      )}
    </p>
  );
}

/**
 * Un aviso corto («Mensaje copiado») DENTRO de la hoja, que se va solo: la notificación de la
 * página queda detrás de una hoja abierta.
 */
export function AvisoFugaz({ texto, alTerminar }: { texto: string; alTerminar: () => void }) {
  // El reloj empieza con cada texto nuevo; otro render (el sondeo) no lo reinicia.
  const terminar = useRef(alTerminar);
  useLayoutEffect(() => {
    terminar.current = alTerminar;
  });
  useEffect(() => {
    const t = window.setTimeout(() => terminar.current(), 2600);
    return () => window.clearTimeout(t);
  }, [texto]);
  return (
    <p
      role="status"
      className="pointer-events-none sticky bottom-3 mx-auto w-fit max-w-full rounded-full bg-texto px-4 py-2 text-center text-subencabezado font-semibold text-fondo shadow-lg"
    >
      {texto}
    </p>
  );
}
