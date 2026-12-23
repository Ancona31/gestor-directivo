"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { Icono } from "@/componentes/ui";
import {
  empresasParaSugerir,
  MAXIMO_EMPRESA,
  type EmpresaProveedora,
} from "@/lib/acceso/proveedor";

/**
 * Campo «Empresa» de los proveedores (maqueta acceso-telegram.html, 9A «Cambiar datos» y 9B
 * «Agregar proveedores»): etiqueta arriba y casilla abajo (regla de colisiones: a 360 px nada se
 * encima), y debajo, al enfocarla vacía o al escribir, las empresas del servicio (las de Material
 * primero) para elegirlas con un toque: así la cuenta queda ligada (empresaElegida).
 */
export function CampoEmpresa({
  valor,
  alCambiar,
  empresas,
  etiqueta = "Empresa",
  ayuda,
  etiquetaArriba = false,
}: {
  valor: string;
  alCambiar: (valor: string) => void;
  empresas: readonly EmpresaProveedora[];
  etiqueta?: string;
  /** «La misma para toda la lista», bajo la etiqueta. */
  ayuda?: string;
  /** La etiqueta como título del grupo, fuera de la tarjeta (maqueta 9A «Cambiar datos»). */
  etiquetaArriba?: boolean;
}) {
  const id = useId();
  // Las sugerencias aparecen al enfocar el campo vacío o al escribir y se quedan hasta elegir una (o hasta que lo escrito ya no
  // se parezca a ninguna): sin cerrarse al perder el foco, para que nada se mueva bajo el dedo.
  const [escrito, setEscrito] = useState(false);
  const sugeridas = empresasParaSugerir(empresas, valor);
  const abiertas = escrito && sugeridas.length > 0;
  const caja = useRef<HTMLTextAreaElement>(null);

  // Una casilla que crece con lo escrito: los nombres de empresa largos dan vuelta, no se recortan.
  useLayoutEffect(() => {
    const t = caja.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }, [valor]);
  const rotulo = etiquetaArriba ? (
    <label htmlFor={id} className="px-4 text-pie text-texto-secundario uppercase">
      {etiqueta}
    </label>
  ) : (
    <label htmlFor={id} className="flex flex-col">
      <span className="text-pie text-texto-secundario">{etiqueta}</span>
      {ayuda ? <small className="text-pie text-texto-terciario">{ayuda}</small> : null}
    </label>
  );
  const tarjeta = (
    <div
      className="esquina-continua flex min-w-0 flex-col gap-1.5 rounded-grupo bg-superficie px-4 pt-2.5 pb-3"
      data-campo-empresa=""
    >
      {etiquetaArriba ? null : rotulo}
      <textarea
        id={id}
        ref={caja}
        rows={1}
        value={valor}
        maxLength={MAXIMO_EMPRESA}
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        placeholder="Nombre de la empresa"
        role="combobox"
        aria-expanded={abiertas}
        aria-controls={`${id}-sugeridas`}
        aria-autocomplete="list"
        onFocus={() => {
          if (!valor.trim()) setEscrito(true);
        }}
        onChange={(e) => {
          setEscrito(true);
          alCambiar(e.currentTarget.value.replace(/\r?\n/g, " "));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
        className="min-h-11 w-full min-w-0 resize-none overflow-hidden rounded-[10px] bg-relleno px-3 py-2.5 text-cuerpo leading-snug text-texto outline-none placeholder:text-texto-terciario focus:shadow-[inset_0_0_0_2px_var(--color-foco)]"
      />
      {abiertas ? (
        <ul
          id={`${id}-sugeridas`}
          role="listbox"
          aria-label="Ya existen en el servicio"
          className="flex flex-col divide-y divide-separador overflow-hidden rounded-[10px] bg-relleno"
        >
          {sugeridas.map((e) => (
            <li key={e.nombre} role="option" aria-selected={false}>
              <button
                type="button"
                data-empresa-sugerida=""
                onClick={() => {
                  alCambiar(e.nombre);
                  setEscrito(false);
                }}
                className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-cuerpo text-texto [overflow-wrap:break-word] active:bg-relleno-fuerte"
              >
                <Icono nombre="edificio" tamano={16} className="shrink-0 text-texto-secundario" />
                <span className="min-w-0 flex-1">{e.nombre}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
  return etiquetaArriba ? (
    <div className="flex min-w-0 flex-col gap-1.5">
      {rotulo}
      {tarjeta}
    </div>
  ) : (
    tarjeta
  );
}
