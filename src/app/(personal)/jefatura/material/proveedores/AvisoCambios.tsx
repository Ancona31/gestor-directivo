"use client";

import { useId, useState } from "react";
import { clases, Icono } from "@/componentes/ui";
import {
  cambiosPorDia,
  deQuienAQuien,
  hastaCuando,
  tituloDelDia,
  type CambioProveedor,
  type CambiosDeUnDia,
} from "@/lib/material/cambios";
import { Grupo } from "./piezas";

/** Claves a la vista por cambio antes de «Ver las N». */
const CLAVES_A_LA_VISTA = 6;

/**
 * «N claves cambian de proveedor desde <fecha>» (1052): una fila plegada por día; al tocarla, de
 * quién a quién y qué claves. Sin pedidos (eso es de Quirófano) ni precios. Nada si no hay cambios.
 */
export function AvisoCambios({
  cambios,
  hoy,
  className,
}: {
  cambios: readonly CambioProveedor[];
  hoy: string;
  className?: string;
}) {
  const dias = cambiosPorDia(cambios);
  if (dias.length === 0) return null;
  return (
    <section aria-label="Cambios de proveedor" className={className}>
      <Grupo>
        {dias.map((d) => (
          <Dia key={d.desde} d={d} hoy={hoy} />
        ))}
      </Grupo>
    </section>
  );
}

function Dia({ d, hoy }: { d: CambiosDeUnDia; hoy: string }) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  return (
    <div className="border-t border-separador first:border-t-0">
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={`${id}-detalle`}
        onClick={() => setAbierto((v) => !v)}
        title={abierto ? "Ocultar el detalle" : "Ver qué claves y de quién a quién"}
        className="flex min-h-[3.25rem] w-full items-center gap-3 py-2 pr-3 pl-3.5 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60"
      >
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-naranja-suave text-naranja-texto"
        >
          <Icono nombre="intercambio" tamano={17} grosor={2.3} />
        </span>
        <span className="min-w-0 flex-1 text-subencabezado font-semibold text-texto [overflow-wrap:anywhere]">
          {tituloDelDia(d, hoy)}
        </span>
        <Icono
          nombre="chevron-derecha"
          tamano={15}
          grosor={2.6}
          className={clases(
            "shrink-0 text-texto-cuaternario transition-transform duration-(--duracion-media) ease-resorte motion-reduce:transition-none",
            abierto && "rotate-90",
          )}
        />
      </button>
      <div id={`${id}-detalle`} hidden={!abierto}>
        <ul role="list" className="flex list-none flex-col gap-0 pb-1 pl-0">
          {d.cambios.map((c, i) => (
            <Cambio key={`${c.anteriorId}-${c.nuevaId}-${c.hasta}-${i}`} c={c} conLinea={i > 0} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function Cambio({ c, conLinea }: { c: CambioProveedor; conLinea: boolean }) {
  const [todas, setTodas] = useState(false);
  const hasta = hastaCuando(c);
  const visibles = todas ? c.claves : c.claves.slice(0, CLAVES_A_LA_VISTA);
  return (
    <li
      className={clases(
        "flex flex-col gap-1.5 py-2.5 pr-4 pl-[3.625rem]",
        conLinea && "border-t border-separador",
      )}
    >
      <p className="text-subencabezado text-texto [overflow-wrap:anywhere]">
        <b>{deQuienAQuien(c)}</b>
        {hasta ? <span className="text-texto-secundario"> · {hasta}</span> : null}
      </p>
      <ul role="list" className="flex list-none flex-col gap-0.5 pl-0">
        {visibles.map((k) => (
          <li key={k.clave} className="flex flex-wrap items-baseline gap-x-2 text-pie">
            <span className="min-w-0 text-texto [overflow-wrap:anywhere]">{k.nombreCorto}</span>
            <span className="text-texto-secundario tabular-nums">{k.clave}</span>
          </li>
        ))}
      </ul>
      {c.claves.length > CLAVES_A_LA_VISTA ? (
        <button
          type="button"
          aria-expanded={todas}
          onClick={() => setTodas((v) => !v)}
          className="-ml-1 inline-flex min-h-9 items-center self-start rounded-[8px] px-1 text-pie font-semibold text-acento focus-visible:outline-3 focus-visible:outline-foco active:opacity-50"
        >
          {todas ? "Ver menos" : `Ver las ${c.claves.length}`}
        </button>
      ) : null}
      <p className="text-pie text-texto-secundario [overflow-wrap:anywhere]">
        {c.motivo}
        {c.quien ? ` · ${c.quien}` : ""}
      </p>
    </li>
  );
}
