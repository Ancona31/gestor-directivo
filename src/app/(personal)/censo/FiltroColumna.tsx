"use client";

import { useId, useRef, useState } from "react";
import { clases, Icono, Popover } from "@/componentes/ui";
import {
  filtroVacio,
  nombreFiltro,
  tipoFiltro,
  type ClaveFiltrable,
  type FiltroColumna,
  type OrdenFilas,
} from "@/lib/dominio/censo/vista";

export interface PropsFiltroColumna {
  clave: ClaveFiltrable;
  filtro: FiltroColumna | undefined;
  alCambiarFiltro: (f: FiltroColumna | null) => void;
  orden: OrdenFilas | null;
  alOrdenar: (direccion: "asc" | "desc" | null) => void;
  /** Valores distintos de la columna con cuántos pacientes tiene cada uno (filtro por valores). */
  valores: () => { valor: string; n: number }[];
  /** Colapsar la columna (lo mismo que el doble clic en su encabezado). */
  alColapsar?: () => void;
}

const ETIQUETA_ORDEN: Record<string, [string, string]> = {
  numero: ["Menor a mayor", "Mayor a menor"],
  dias: ["Menos días primero", "Más días primero"],
  hb: ["Menor a mayor", "Mayor a menor"],
  ingreso: ["Más antiguo primero", "Más reciente primero"],
  pendientes: ["Menos pendientes primero", "Más pendientes primero"],
  estado: ["Por recorrido", "Recorrido al revés"],
};

const claseOpcion =
  "flex min-h-9 w-full items-center gap-2 rounded-[7px] px-2 text-left text-pie text-texto [@media(hover:hover)]:hover:bg-relleno-suave";

/**
 * Menú de una columna, estilo hoja de cálculo (ronda del 2 dic, punto 17): ordenar ascendente o
 * descendente y filtrar por valores (casillas), por rango («más de N», fechas) o por texto que
 * contiene. Todo se aplica al instante, sin botón «Aplicar». Sirve con ratón y con toque.
 */
export function ContenidoFiltro({
  clave,
  filtro,
  alCambiarFiltro,
  orden,
  alOrdenar,
  valores,
  alColapsar,
}: PropsFiltroColumna) {
  const tipo = tipoFiltro(clave);
  const [asc, desc] = ETIQUETA_ORDEN[clave] ?? ["A → Z", "Z → A"];
  const dir = orden?.clave === clave ? orden.direccion : null;
  const id = useId();

  return (
    <div className="flex flex-col gap-1" data-filtro-columna={clave}>
      <div role="group" aria-label="Ordenar" className="flex flex-col">
        {(
          [
            ["asc", asc, "chevron-arriba"],
            ["desc", desc, "chevron-abajo"],
          ] as const
        ).map(([d, t, i]) => (
          <button
            key={d}
            type="button"
            aria-pressed={dir === d}
            onClick={() => alOrdenar(dir === d ? null : d)}
            className={clases(claseOpcion, dir === d && "font-semibold text-acento")}
          >
            <Icono nombre={i} tamano={13} grosor={2.4} className="shrink-0" />
            <span className="flex-1">{t}</span>
            {dir === d ? <Icono nombre="cheque" tamano={13} grosor={2.6} /> : null}
          </button>
        ))}
        {alColapsar ? (
          <button type="button" onClick={alColapsar} className={claseOpcion}>
            <Icono nombre="columnas" tamano={13} grosor={2.2} className="shrink-0" />
            <span className="flex-1">Colapsar columna</span>
          </button>
        ) : null}
      </div>
      <div className="mx-2 border-t border-separador" />
      <div className="flex items-center justify-between px-2 pt-0.5">
        <p className="text-leyenda font-semibold text-texto-secundario">Filtrar</p>
        {!filtroVacio(filtro) ? (
          <button
            type="button"
            onClick={() => alCambiarFiltro(null)}
            className="text-leyenda font-semibold text-acento"
          >
            Quitar filtro
          </button>
        ) : null}
      </div>
      {tipo === "valores" ? (
        <FiltroValores
          filtro={filtro?.tipo === "valores" ? filtro : undefined}
          valores={valores()}
          alCambiar={alCambiarFiltro}
        />
      ) : tipo === "texto" ? (
        <label className="mx-2 flex h-9 items-center gap-1.5 rounded-[8px] bg-relleno px-2">
          <Icono nombre="lupa" tamano={13} className="shrink-0 text-texto-secundario" />
          <span className="sr-only">{`${nombreFiltro(clave)} contiene`}</span>
          <input
            type="search"
            enterKeyHint="done"
            value={filtro?.tipo === "texto" ? filtro.texto : ""}
            onChange={(e) =>
              alCambiarFiltro(e.target.value ? { tipo: "texto", texto: e.target.value } : null)
            }
            placeholder="Contiene…"
            className="h-full min-w-0 flex-1 bg-transparent text-pie text-texto outline-none placeholder:text-texto-secundario"
          />
        </label>
      ) : tipo === "numero" ? (
        <FiltroRango
          id={id}
          tipo="numero"
          desde={filtro?.tipo === "numero" ? filtro.mayorQue : null}
          hasta={filtro?.tipo === "numero" ? filtro.hasta : null}
          alCambiar={(a, b) =>
            alCambiarFiltro(
              a === null && b === null
                ? null
                : { tipo: "numero", mayorQue: a as number | null, hasta: b as number | null },
            )
          }
        />
      ) : (
        <FiltroRango
          id={id}
          tipo="fecha"
          desde={filtro?.tipo === "fecha" ? filtro.desde : null}
          hasta={filtro?.tipo === "fecha" ? filtro.hasta : null}
          alCambiar={(a, b) =>
            alCambiarFiltro(
              a === null && b === null
                ? null
                : { tipo: "fecha", desde: a as string | null, hasta: b as string | null },
            )
          }
        />
      )}
    </div>
  );
}

function FiltroValores({
  filtro,
  valores,
  alCambiar,
}: {
  filtro: Extract<FiltroColumna, { tipo: "valores" }> | undefined;
  valores: { valor: string; n: number }[];
  alCambiar: (f: FiltroColumna | null) => void;
}) {
  // «Ninguno» solo existe mientras se elige: desmarcar «Todos» y luego marcar uno = «solo ese».
  // Sin nada marcado no se filtra a cero (un censo vacío por error no sirve de nada).
  const [ninguno, setNinguno] = useState(false);
  const marcados = new Set(ninguno ? [] : (filtro?.valores ?? valores.map((v) => v.valor)));
  const todos = valores.every((v) => marcados.has(v.valor));
  const fijar = (lista: string[]) => {
    if (lista.length === 0) {
      setNinguno(true);
      alCambiar(null);
      return;
    }
    setNinguno(false);
    alCambiar(
      lista.length === valores.length && valores.every((v) => lista.includes(v.valor))
        ? null
        : { tipo: "valores", valores: lista },
    );
  };
  return (
    <div className="max-h-[min(44dvh,18rem)] overflow-y-auto overscroll-contain [scrollbar-width:thin]">
      <label className={clases(claseOpcion, "cursor-pointer font-medium")}>
        <input
          type="checkbox"
          className="casilla-densa"
          checked={todos}
          ref={(el) => {
            if (el) el.indeterminate = !todos && marcados.size > 0;
          }}
          onChange={() => fijar(todos ? [] : valores.map((v) => v.valor))}
        />
        <span className="flex-1">Todos</span>
      </label>
      {valores.map((v) => (
        <label key={v.valor} className={clases(claseOpcion, "cursor-pointer")}>
          <input
            type="checkbox"
            className="casilla-densa"
            checked={marcados.has(v.valor)}
            onChange={() =>
              fijar(
                marcados.has(v.valor)
                  ? valores.map((x) => x.valor).filter((x) => x !== v.valor && marcados.has(x))
                  : valores.map((x) => x.valor).filter((x) => x === v.valor || marcados.has(x)),
              )
            }
          />
          <span className="min-w-0 flex-1 truncate">{v.valor || "—"}</span>
          <span className="text-leyenda text-texto-secundario tabular-nums">{v.n}</span>
        </label>
      ))}
    </div>
  );
}

function FiltroRango({
  id,
  tipo,
  desde,
  hasta,
  alCambiar,
}: {
  id: string;
  tipo: "numero" | "fecha";
  desde: number | string | null;
  hasta: number | string | null;
  alCambiar: (desde: number | string | null, hasta: number | string | null) => void;
}) {
  const leer = (v: string): number | string | null =>
    v === "" ? null : tipo === "numero" ? (Number.isFinite(Number(v)) ? Number(v) : null) : v;
  const campo =
    "h-9 min-w-0 flex-1 rounded-[8px] bg-relleno px-2 text-pie text-texto tabular-nums outline-none";
  return (
    <div className="flex flex-col gap-1.5 px-2 pb-1">
      <label htmlFor={`${id}-a`} className="flex items-center gap-2 text-pie text-texto">
        <span className="w-14 shrink-0 text-texto-secundario">
          {tipo === "numero" ? "Más de" : "Desde"}
        </span>
        <input
          id={`${id}-a`}
          type={tipo === "numero" ? "number" : "date"}
          inputMode={tipo === "numero" ? "decimal" : undefined}
          value={desde ?? ""}
          onChange={(e) => alCambiar(leer(e.target.value), hasta)}
          className={campo}
        />
      </label>
      <label htmlFor={`${id}-b`} className="flex items-center gap-2 text-pie text-texto">
        <span className="w-14 shrink-0 text-texto-secundario">Hasta</span>
        <input
          id={`${id}-b`}
          type={tipo === "numero" ? "number" : "date"}
          inputMode={tipo === "numero" ? "decimal" : undefined}
          value={hasta ?? ""}
          onChange={(e) => alCambiar(desde, leer(e.target.value))}
          className={campo}
        />
      </label>
    </div>
  );
}

/**
 * El control del encabezado: un botón discreto (un embudo, con el acento si la columna está
 * filtrada u ordenada) que abre el menú. Funciona con ratón y con toque.
 */
export function BotonFiltroColumna(props: PropsFiltroColumna & { titulo: string }) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const activo = !filtroVacio(props.filtro);
  const ordenada = props.orden?.clave === props.clave;
  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-label={`Filtrar y ordenar ${props.titulo}${activo ? " (filtrada)" : ""}`}
        title={activo ? "Filtrada · toca para cambiar" : "Filtrar y ordenar"}
        data-filtrada={activo || undefined}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          setAbierto((a) => !a);
        }}
        className={clases(
          "relative ml-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-[5px] after:absolute after:-inset-1.5 after:content-[''] hover:bg-relleno",
          activo ? "bg-acento-suave text-acento" : ordenada ? "text-texto" : "text-texto-terciario",
        )}
      >
        <Icono nombre="filtro" tamano={11} grosor={2.4} />
      </button>
      <Popover
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        ancla={boton}
        ancho={264}
        velo="auto"
        role="dialog"
        aria-label={`Filtrar y ordenar: ${props.titulo}`}
        className="rounded-[0.875rem] p-1.5 font-normal whitespace-normal"
      >
        <p className="px-2 pt-1 pb-1 text-pie font-semibold text-texto">{props.titulo}</p>
        <ContenidoFiltro
          {...props}
          alColapsar={
            props.alColapsar
              ? () => {
                  setAbierto(false);
                  props.alColapsar?.();
                }
              : undefined
          }
        />
      </Popover>
    </>
  );
}

/**
 * Teléfono (sin encabezados de tabla): «Filtros» abre la lista de columnas; al tocar una, su menú
 * (el mismo de la tabla). Solo en «Mi vista».
 */
export function FiltrosTelefono({
  columnas,
  filtros,
  menu,
}: {
  columnas: readonly { clave: ClaveFiltrable; titulo: string }[];
  filtros: Partial<Record<ClaveFiltrable, FiltroColumna>>;
  menu: (clave: ClaveFiltrable) => PropsFiltroColumna;
}) {
  const [abierto, setAbierto] = useState(false);
  const [elegida, setElegida] = useState<ClaveFiltrable | null>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const activos = columnas.filter((c) => !filtroVacio(filtros[c.clave])).length;
  const actual = elegida ? columnas.find((c) => c.clave === elegida) : null;
  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={abierto}
        onClick={() => {
          setElegida(null);
          setAbierto((a) => !a);
        }}
        className={clases(
          "boton-resorte inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-[10px] px-3 text-pie font-semibold",
          activos ? "bg-acento-suave text-acento" : "bg-relleno text-texto",
        )}
      >
        <Icono nombre="filtro" tamano={14} grosor={2.2} />
        {activos ? `Filtros · ${activos}` : "Filtros"}
      </button>
      <Popover
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        ancla={boton}
        ancho={300}
        alinear="fin"
        velo="auto"
        role="dialog"
        aria-label="Filtrar y ordenar por columna"
        className="rounded-[0.875rem] p-1.5"
      >
        {actual ? (
          <>
            <button
              type="button"
              onClick={() => setElegida(null)}
              className="flex min-h-9 items-center gap-1 px-1 text-pie font-semibold text-acento"
            >
              <Icono nombre="chevron-derecha" tamano={14} grosor={2.4} className="rotate-180" />
              {actual.titulo}
            </button>
            <ContenidoFiltro {...menu(actual.clave)} />
          </>
        ) : (
          <div className="flex max-h-[min(60dvh,28rem)] flex-col overflow-y-auto">
            <p className="px-2 pt-1 pb-1 text-pie font-semibold text-texto">Filtrar por columna</p>
            {columnas.map((c) => (
              <button
                key={c.clave}
                type="button"
                onClick={() => setElegida(c.clave)}
                className={claseOpcion}
              >
                <span className="flex-1">{c.titulo}</span>
                {!filtroVacio(filtros[c.clave]) ? (
                  <span className="text-leyenda font-semibold text-acento">Filtrada</span>
                ) : null}
                <Icono
                  nombre="chevron-derecha"
                  tamano={13}
                  grosor={2.4}
                  className="text-texto-terciario"
                />
              </button>
            ))}
          </div>
        )}
      </Popover>
    </>
  );
}

/**
 * Aviso fijo cuando la lista no es todo el piso (punto 19): «Viendo 8 de 30 pacientes · Quitar
 * filtros». Nunca debe poder creerse que el piso está completo cuando hay un filtro.
 */
export function AvisoFiltrado({
  n,
  total,
  detalle,
  alQuitar,
  className,
}: {
  n: number;
  total: number;
  detalle: readonly string[];
  alQuitar: () => void;
  className?: string;
}) {
  return (
    <div
      role="status"
      data-aviso-filtro=""
      className={clases(
        "flex min-h-9 min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[10px] bg-acento-suave px-3 py-1.5 text-pie text-acento shadow-[0_1px_0_var(--color-separador)]",
        className,
      )}
    >
      <Icono nombre="filtro" tamano={14} grosor={2.4} className="shrink-0" />
      <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">
        Viendo {n} de {total} pacientes
      </span>
      <span aria-hidden="true">·</span>
      <button
        type="button"
        onClick={alQuitar}
        className="relative shrink-0 font-semibold whitespace-nowrap underline-offset-2 after:absolute after:-inset-2 after:content-[''] [@media(hover:hover)]:hover:underline"
      >
        Quitar filtros
      </button>
      {detalle.length ? (
        // En el teléfono, en su propia línea; en escritorio, a la derecha, recortado si no cabe.
        <span
          className="min-w-0 basis-full truncate pl-[22px] text-texto-secundario lg:flex-1 lg:basis-0 lg:pl-1"
          title={detalle.join(" · ")}
        >
          {detalle.join(" · ")}
        </span>
      ) : null}
    </div>
  );
}
