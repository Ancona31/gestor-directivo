import type { HTMLAttributes, ReactNode } from "react";
import { clases } from "./clases";

export interface PropsTarjeta extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  titulo?: ReactNode;
  descripcion?: ReactNode;
  /** Botones o enlaces en la esquina del encabezado. */
  acciones?: ReactNode;
  /** Pie (acciones principales, totales). */
  pie?: ReactNode;
  como?: "section" | "article" | "div";
  /** Nivel del encabezado del título. */
  nivel?: 2 | 3 | 4;
  relleno?: "ninguno" | "normal";
}

/** Superficie agrupadora. Sin bordes pesados: separa por sombra y fondo. */
export function Tarjeta({
  titulo,
  descripcion,
  acciones,
  pie,
  como: Elemento = "section",
  nivel = 2,
  relleno = "normal",
  className,
  children,
  ...resto
}: PropsTarjeta) {
  const Encabezado = `h${nivel}` as const;
  const p = relleno === "normal" ? "px-4 sm:px-5" : "";
  return (
    <Elemento className={clases("flex min-w-0 flex-col rounded-lg bg-superficie shadow-tarjeta", className)} {...resto}>
      {titulo || acciones ? (
        <header className={clases("flex flex-wrap items-start justify-between gap-x-4 gap-y-2 pt-4", p, relleno === "ninguno" && "px-4 pb-3")}>
          <div className="flex min-w-0 flex-col gap-0.5">
            {titulo ? <Encabezado className="text-subtitulo text-texto">{titulo}</Encabezado> : null}
            {descripcion ? <p className="text-nota text-texto-secundario">{descripcion}</p> : null}
          </div>
          {acciones ? <div className="flex shrink-0 items-center gap-2">{acciones}</div> : null}
        </header>
      ) : null}
      {children !== undefined ? <div className={clases("min-w-0 flex-1", p, relleno === "normal" && "py-4")}>{children}</div> : null}
      {pie ? <footer className={clases("border-t border-borde py-3", p || "px-4")}>{pie}</footer> : null}
    </Elemento>
  );
}
