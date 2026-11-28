"use client";

import { useId, useRef, useState } from "react";
import { clases } from "./clases";
import { Icono } from "./Icono";

export interface PropsBarraBusqueda {
  valor: string;
  alCambiar: (valor: string) => void;
  marcador?: string;
  /** Nombre accesible del campo. */
  etiqueta?: string;
  className?: string;
}

/**
 * Barra de búsqueda de iOS: lupa, botón para borrar y "Cancelar" que aparece
 * al enfocar (borra y suelta el foco).
 */
export function BarraBusqueda({
  valor,
  alCambiar,
  marcador = "Buscar",
  etiqueta = "Buscar",
  className,
}: PropsBarraBusqueda) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [enfocada, setEnfocada] = useState(false);
  const activa = enfocada || valor !== "";
  return (
    <div role="search" className={clases("flex items-center", className)}>
      <label
        htmlFor={id}
        className="relative flex h-9 min-w-0 flex-1 items-center rounded-full bg-relleno"
      >
        <span className="sr-only">{etiqueta}</span>
        <Icono
          nombre="lupa"
          tamano={17}
          grosor={2.3}
          className="pointer-events-none absolute left-3 text-texto-secundario"
        />
        <input
          ref={ref}
          id={id}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={valor}
          placeholder={marcador}
          onChange={(e) => alCambiar(e.currentTarget.value)}
          onFocus={() => setEnfocada(true)}
          onBlur={() => setEnfocada(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              alCambiar("");
              ref.current?.blur();
            }
          }}
          className="h-full min-w-0 flex-1 appearance-none bg-transparent pr-9 pl-9 text-cuerpo text-texto outline-none placeholder:text-texto-secundario [&::-webkit-search-cancel-button]:appearance-none"
        />
        {valor ? (
          <button
            type="button"
            aria-label="Borrar búsqueda"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              alCambiar("");
              ref.current?.focus();
            }}
            className="absolute right-0 flex size-9 items-center justify-center text-texto-cuaternario"
          >
            <Icono nombre="borrar-circulo" tamano={17} />
          </button>
        ) : null}
      </label>
      <div
        className={clases(
          "grid overflow-hidden transition-[grid-template-columns,opacity] duration-(--duracion-lenta) ease-resorte",
          activa ? "grid-cols-[1fr] opacity-100" : "grid-cols-[0fr] opacity-0",
        )}
      >
        <button
          type="button"
          tabIndex={activa ? 0 : -1}
          aria-hidden={!activa}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            alCambiar("");
            ref.current?.blur();
            setEnfocada(false);
          }}
          className="min-h-toque min-w-0 pl-3 text-cuerpo whitespace-nowrap text-acento active:opacity-50"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
