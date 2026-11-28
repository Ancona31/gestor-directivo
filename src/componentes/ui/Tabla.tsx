"use client";

import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { Casilla } from "./Casilla";
import { clases } from "./clases";
import { Icono } from "./Icono";
import {
  alternarColumna,
  ordenarFilas,
  siguienteOrden,
  type Orden,
  type ValorOrdenable,
} from "./tabla-orden";

export interface ColumnaTabla<T> {
  /** Identificador único de la columna. */
  clave: string;
  titulo: string;
  /** Valor para ordenar (y para mostrar si no hay `celda`). */
  valor?: (fila: T) => ValorOrdenable;
  /** Cómo se pinta la celda. Si se omite, se muestra `valor` como texto. */
  celda?: (fila: T) => ReactNode;
  /** Por omisión true si hay `valor`. */
  ordenable?: boolean;
  /** Por omisión true. Pon false a lo que siempre debe verse (nombre, alertas). */
  ocultable?: boolean;
  alinear?: "inicio" | "centro" | "fin";
  /** Clases extra para th y td, p. ej. "min-w-40" o "whitespace-normal" (las celdas no parten renglón por omisión). */
  className?: string;
}

export interface PropsTabla<T> {
  /** Título accesible (caption). Visible salvo `tituloOculto`. */
  titulo: string;
  tituloOculto?: boolean;
  columnas: ColumnaTabla<T>[];
  filas: readonly T[];
  claveFila: (fila: T) => string;
  /** Hace cada fila tocable (y enfocable con teclado: Enter o Espacio). */
  alElegirFila?: (fila: T) => void;
  /** Texto accesible de la fila al ser tocable, p. ej. "Abrir Paciente Prueba Uno". */
  etiquetaFila?: (fila: T) => string;
  ordenInicial?: Orden | null;
  /** Columnas ocultas. Si se pasa, la tabla es controlada (para vistas guardadas). */
  ocultas?: string[];
  ocultasIniciales?: string[];
  alCambiarOcultas?: (ocultas: string[]) => void;
  /** Deja fija la primera columna al desplazarse a los lados (móvil). */
  primeraColumnaFija?: boolean;
  /** Alto máximo del área con scroll; el encabezado queda fijo. */
  altoMaximo?: string;
  densidad?: "comoda" | "compacta";
  /** Lo que se muestra si no hay filas. */
  vacio?: ReactNode;
  /** Controles extra en la barra superior (filtros, botones). */
  herramientas?: ReactNode;
}

const alineacion = { inicio: "text-left", centro: "text-center", fin: "text-right" } as const;

function textoDe(v: ValorOrdenable): ReactNode {
  if (v === null || v === undefined) return "—";
  if (v instanceof Date) return v.toLocaleDateString("es-MX");
  if (typeof v === "boolean") return v ? "Sí" : "No";
  return String(v);
}

/**
 * Tabla genérica tipada: columnas por configuración, ocultables, orden
 * ascendente/descendente por columna, encabezado fijo, scroll horizontal en
 * móvil y filas tocables. Sin dependencias.
 */
export function Tabla<T>({
  titulo,
  tituloOculto = false,
  columnas,
  filas,
  claveFila,
  alElegirFila,
  etiquetaFila,
  ordenInicial = null,
  ocultas: ocultasControladas,
  ocultasIniciales = [],
  alCambiarOcultas,
  primeraColumnaFija = false,
  altoMaximo = "70dvh",
  densidad = "comoda",
  vacio,
  herramientas,
}: PropsTabla<T>) {
  const idPanel = useId();
  const [orden, setOrden] = useState<Orden | null>(ordenInicial);
  const [ocultasInternas, setOcultasInternas] = useState<string[]>(ocultasIniciales);
  const [panelAbierto, setPanelAbierto] = useState(false);
  const ocultas = ocultasControladas ?? ocultasInternas;

  const visibles = columnas.filter((c) => !ocultas.includes(c.clave));
  const ocultables = columnas.filter((c) => c.ocultable !== false);

  const ordenadas = useMemo(() => {
    if (!orden) return filas;
    const col = columnas.find((c) => c.clave === orden.clave);
    if (!col?.valor) return filas;
    return ordenarFilas(filas, col.valor, orden.direccion);
  }, [filas, columnas, orden]);

  function alternar(clave: string) {
    const nuevas = alternarColumna(ocultas, clave, columnas.length);
    if (ocultasControladas === undefined) setOcultasInternas(nuevas);
    alCambiarOcultas?.(nuevas);
  }

  function teclaFila(evento: KeyboardEvent<HTMLTableRowElement>, fila: T) {
    if (evento.target !== evento.currentTarget) return;
    if (evento.key === "Enter" || evento.key === " ") {
      evento.preventDefault();
      alElegirFila?.(fila);
    }
  }

  const celdaY = densidad === "compacta" ? "py-2.5" : "py-3.5";
  const fija = (i: number) =>
    primeraColumnaFija && i === 0
      ? "sticky left-0 z-[1] bg-inherit shadow-[1px_0_0_var(--color-borde)]"
      : "";

  return (
    <div className="esquina-continua flex min-w-0 flex-col overflow-hidden rounded-grupo bg-superficie">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 pb-3">
        <p
          className={clases("text-titulo-3 font-bold text-texto", tituloOculto && "sr-only")}
          aria-hidden="true"
        >
          {titulo}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {herramientas}
          {ocultables.length > 0 ? (
            <button
              type="button"
              aria-expanded={panelAbierto}
              aria-controls={idPanel}
              onClick={() => setPanelAbierto((a) => !a)}
              className={clases(
                "relative inline-flex h-9 items-center gap-1.5 rounded-full bg-relleno px-3.5 text-subencabezado font-semibold text-acento",
                "transition-transform duration-(--duracion-instante) active:scale-[0.97] after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
              )}
            >
              <Icono nombre="columnas" tamano={18} />
              Columnas
              {ocultas.length > 0 ? (
                <span className="font-normal text-texto-secundario tabular-nums">
                  · {ocultas.length}
                </span>
              ) : null}
              <Icono nombre={panelAbierto ? "chevron-arriba" : "chevron-abajo"} tamano={16} />
            </button>
          ) : null}
        </div>
      </div>

      {panelAbierto ? (
        <fieldset id={idPanel} className="animate-aparecer border-t border-separador px-5 py-2">
          <legend className="sr-only">Columnas visibles</legend>
          <div className="grid grid-cols-1 gap-x-6 min-[400px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {ocultables.map((c) => (
              <Casilla
                key={c.clave}
                etiqueta={c.titulo}
                checked={!ocultas.includes(c.clave)}
                onChange={() => alternar(c.clave)}
              />
            ))}
          </div>
        </fieldset>
      ) : null}

      <div
        className="relative overflow-auto overscroll-x-contain"
        style={{ maxHeight: altoMaximo }}
        tabIndex={0}
        role="region"
        aria-label={`${titulo} (desplazable)`}
      >
        <table className="w-full border-separate border-spacing-0 text-subencabezado">
          <caption className="sr-only">
            {titulo}
            {orden
              ? `, ordenada por ${columnas.find((c) => c.clave === orden.clave)?.titulo ?? ""} ${orden.direccion === "asc" ? "ascendente" : "descendente"}`
              : ""}
          </caption>
          <thead>
            <tr>
              {visibles.map((c, i) => {
                const ordenable = c.ordenable ?? Boolean(c.valor);
                const activa = orden?.clave === c.clave;
                return (
                  <th
                    key={c.clave}
                    scope="col"
                    aria-sort={
                      activa ? (orden.direccion === "asc" ? "ascending" : "descending") : undefined
                    }
                    className={clases(
                      "material-barra sticky top-0 z-[2] border-y border-separador px-4 text-pie font-semibold whitespace-nowrap text-texto-secundario first:pl-5 last:pr-5",
                      alineacion[c.alinear ?? "inicio"],
                      ordenable ? "py-0" : "py-3",
                      primeraColumnaFija && i === 0 && "left-0",
                      primeraColumnaFija && i === 0 && "z-[3]",
                      c.className,
                    )}
                  >
                    {ordenable ? (
                      <button
                        type="button"
                        onClick={() => setOrden(siguienteOrden(orden, c.clave))}
                        className={clases(
                          "-mx-2 inline-flex min-h-toque items-center gap-1 rounded-md px-2 transition-colors hover:text-texto",
                          activa && "text-texto",
                          c.alinear === "fin" && "flex-row-reverse",
                        )}
                      >
                        {c.titulo}
                        <Icono
                          nombre={
                            activa
                              ? orden.direccion === "asc"
                                ? "chevron-arriba"
                                : "chevron-abajo"
                              : "ordenar"
                          }
                          tamano={16}
                          className={activa ? "text-acento" : "opacity-40"}
                        />
                        <span className="sr-only">
                          {activa
                            ? orden.direccion === "asc"
                              ? ", orden ascendente; tocar para descendente"
                              : ", orden descendente; tocar para quitar el orden"
                            : ", tocar para ordenar"}
                        </span>
                      </button>
                    ) : (
                      c.titulo
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {ordenadas.length === 0
              ? null
              : ordenadas.map((fila) => (
                  <tr
                    key={claveFila(fila)}
                    tabIndex={alElegirFila ? 0 : undefined}
                    aria-label={alElegirFila && etiquetaFila ? etiquetaFila(fila) : undefined}
                    onClick={alElegirFila ? () => alElegirFila(fila) : undefined}
                    onKeyDown={alElegirFila ? (e) => teclaFila(e, fila) : undefined}
                    className={clases(
                      "group bg-superficie transition-colors duration-(--duracion-instante)",
                      alElegirFila &&
                        "cursor-pointer active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/50 focus-visible:outline-offset-[-3px]",
                    )}
                  >
                    {visibles.map((c, i) => (
                      <td
                        key={c.clave}
                        className={clases(
                          "border-b border-separador px-4 align-middle whitespace-nowrap text-texto first:pl-5 last:pr-5 group-last:border-b-0",
                          celdaY,
                          alineacion[c.alinear ?? "inicio"],
                          c.alinear === "fin" && "tabular-nums",
                          fija(i),
                          c.className,
                        )}
                      >
                        {c.celda ? c.celda(fila) : textoDe(c.valor?.(fila))}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {ordenadas.length === 0 ? (
        <div className="border-t border-separador px-3">
          {vacio ?? (
            <p className="py-8 text-center text-nota text-texto-secundario">No hay registros.</p>
          )}
        </div>
      ) : null}
      <p
        className="border-t border-separador px-5 py-2.5 text-pie text-texto-secundario tabular-nums"
        aria-live="polite"
      >
        {ordenadas.length === 1 ? "1 registro" : `${ordenadas.length} registros`}
        {ocultas.length > 0
          ? ` · ${ocultas.length} ${ocultas.length === 1 ? "columna oculta" : "columnas ocultas"}`
          : ""}
      </p>
    </div>
  );
}
