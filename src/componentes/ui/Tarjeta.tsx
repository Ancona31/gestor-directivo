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

/**
 * Sección "inset grouped" de iOS: superficie blanca (gris elevado en oscuro)
 * sobre el fondo agrupado, esquinas grandes, sin borde ni sombra.
 */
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
    <Elemento
      className={clases(
        "esquina-continua flex min-w-0 flex-col rounded-grupo bg-superficie",
        className,
      )}
      {...resto}
    >
      {titulo || acciones ? (
        <header
          className={clases(
            "flex flex-wrap items-start justify-between gap-x-4 gap-y-2 pt-4",
            p || "px-4 pb-3",
          )}
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            {titulo ? (
              <Encabezado className="text-encabezado text-texto">{titulo}</Encabezado>
            ) : null}
            {descripcion ? (
              <p className="text-subencabezado text-texto-secundario">{descripcion}</p>
            ) : null}
          </div>
          {acciones ? (
            <div className="-my-1 flex shrink-0 items-center gap-2">{acciones}</div>
          ) : null}
        </header>
      ) : null}
      {children !== undefined ? (
        <div
          className={clases(
            "min-w-0 flex-1",
            p,
            relleno === "normal" && (titulo || acciones ? "pt-3 pb-4" : "py-4"),
          )}
        >
          {children}
        </div>
      ) : null}
      {pie ? (
        <footer className={clases("border-t border-separador py-3", p || "px-4")}>{pie}</footer>
      ) : null}
    </Elemento>
  );
}
