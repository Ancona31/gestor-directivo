"use client";

import { useId, type ReactNode } from "react";
import { clases, Icono } from "@/componentes/ui";
import { CATEGORIA_PROPIA } from "@/lib/material/claves";
import type { MapaContratadas } from "@/lib/material/contratos";
import type { ResultadoClave } from "@/lib/material/lectura";
import { useQuienLoTrae } from "./contratadas";
import { useBusquedaClaves } from "../claves/useBusquedaClaves";

/** Cuántos resultados del catálogo se ven a la vez al agregar piezas. */
export const RESULTADOS_A_LA_VISTA = 8;

/** Campo de búsqueda de 44 px (lupa, borrar y Escape). */
export function CampoBusqueda({
  valor,
  alCambiar,
  etiqueta,
  marcador,
  grande = false,
  enfocar = false,
}: {
  valor: string;
  alCambiar: (v: string) => void;
  etiqueta: string;
  marcador: string;
  grande?: boolean;
  /** El buscador se abrió para escribir: el foco va directo a él. */
  enfocar?: boolean;
}) {
  const id = useId();
  return (
    <div role="search" className="flex min-w-0 flex-1">
      <label
        htmlFor={id}
        className={clases(
          "relative flex min-w-0 flex-1 items-center bg-relleno focus-within:outline-3 focus-within:outline-foco",
          grande ? "h-[3.25rem] rounded-[14px]" : "h-11 rounded-[12px]",
        )}
      >
        <span className="sr-only">{etiqueta}</span>
        <Icono
          nombre="lupa"
          tamano={grande ? 20 : 17}
          grosor={2.3}
          className={clases(
            "pointer-events-none absolute text-texto-secundario",
            grande ? "left-4" : "left-3",
          )}
        />
        <input
          id={id}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          // Solo cuando la persona pidió abrirlo («Agregar pieza»).
          autoFocus={enfocar}
          value={valor}
          onChange={(e) => alCambiar(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") alCambiar("");
          }}
          placeholder={marcador}
          className={clases(
            "h-full min-w-0 flex-1 appearance-none bg-transparent pr-11 text-texto outline-none placeholder:text-texto-secundario [&::-webkit-search-cancel-button]:appearance-none",
            grande ? "pl-12 text-titulo-3" : "pl-9 text-cuerpo",
          )}
        />
        {valor ? (
          <button
            type="button"
            aria-label="Borrar búsqueda"
            title="Borrar búsqueda"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => alCambiar("")}
            className="absolute right-0 flex size-11 items-center justify-center rounded-full text-texto-cuaternario focus-visible:outline-3 focus-visible:outline-foco"
          >
            <Icono nombre="borrar-circulo" tamano={19} />
          </button>
        ) : null}
      </label>
    </div>
  );
}

/** Botón redondo de agregar o quitar (44 px de toque), con nombre accesible y burbuja. */
export function BotonPoner({
  puesta,
  nombre,
  alTocar,
  deshabilitado,
}: {
  puesta: boolean;
  nombre: string;
  alTocar: () => void;
  deshabilitado?: boolean;
}) {
  const texto = puesta ? `Quitar ${nombre}` : `Agregar ${nombre}`;
  return (
    <button
      type="button"
      onClick={alTocar}
      disabled={deshabilitado}
      aria-pressed={puesta}
      aria-label={texto}
      title={puesta ? "Quitar" : "Agregar"}
      className="relative flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-3 focus-visible:outline-foco disabled:opacity-40"
    >
      <span
        aria-hidden="true"
        className={clases(
          "inline-flex size-8 items-center justify-center rounded-full transition-colors duration-(--duracion-rapida) motion-reduce:transition-none",
          puesta ? "bg-acento-solido text-sobre-acento" : "bg-acento-suave text-acento",
        )}
      >
        <Icono nombre={puesta ? "cheque" : "mas"} tamano={16} grosor={2.6} />
      </span>
    </button>
  );
}

/** Una fila de resultado del catálogo: nombre corto, clave y su botón. */
export function FilaPieza({
  nombre,
  detalle,
  accion,
}: {
  nombre: ReactNode;
  detalle: ReactNode;
  accion: ReactNode;
}) {
  return (
    <li className="flex min-h-[3.25rem] items-center gap-2 py-1 pl-1 [&+&]:shadow-[inset_0_0.5px_0_var(--color-separador)]">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-subencabezado font-semibold text-texto [overflow-wrap:anywhere]">
          {nombre}
        </span>
        <span className="text-pie text-texto-secundario tabular-nums">{detalle}</span>
      </span>
      {accion}
    </li>
  );
}

/**
 * Buscador del catálogo de claves (el mismo de la etapa 1: app.buscar_claves_material) para
 * agregar piezas. Muestra pocas a la vez: nunca una lista de cientos.
 */
export function BuscadorDePiezas({
  texto,
  puestas,
  alAlternar,
  limite = RESULTADOS_A_LA_VISTA,
  ocupado = false,
  conPropias = false,
}: {
  texto: string;
  /** Claves ya puestas (se ven con ✓ y se pueden quitar). */
  puestas: ReadonlySet<string>;
  alAlternar: (r: ResultadoClave, puesta: boolean) => void;
  limite?: number;
  ocupado?: boolean;
  /** También las que agregó el servicio. Los contratos solo llevan las del catálogo nacional. */
  conPropias?: boolean;
}) {
  const busqueda = useBusquedaClaves(texto);
  const quien = useQuienLoTrae();
  if (!busqueda.activa)
    return (
      <p className="px-1 py-2 text-pie text-texto-secundario">
        Busca como la pides: «cortical 4.5», «DHS», «placa volar» o su clave.
      </p>
    );
  if (busqueda.error)
    return (
      <p className="px-1 py-2 text-pie font-semibold text-rojo-texto" role="alert">
        {busqueda.error}
      </p>
    );
  if (busqueda.resultados === null)
    return (
      <p className="px-1 py-2 text-pie text-texto-secundario" role="status">
        Buscando…
      </p>
    );
  const resultados = conPropias
    ? busqueda.resultados
    : busqueda.resultados.filter((r) => r.categoria !== CATEGORIA_PROPIA);
  if (resultados.length === 0)
    return (
      <p className="px-1 py-2 text-pie text-texto-secundario" role="status">
        Nada con ese nombre en el catálogo. Prueba con otra palabra o la clave.
      </p>
    );
  const visibles = resultados.slice(0, limite);
  return (
    <ul role="list" aria-label="Piezas del catálogo" className="flex list-none flex-col pl-0">
      {visibles.map((r) => {
        const puesta = puestas.has(r.clave);
        return (
          <FilaPieza
            key={r.clave}
            nombre={r.nombreCorto}
            detalle={
              <>
                {r.clave}
                {r.excluida ? <span className="text-rojo-texto"> · excluida</span> : null}
                {r.categoria === CATEGORIA_PROPIA ? " · propia del servicio" : null}
                {textoContratada(quien, r.clave)}
              </>
            }
            accion={
              <BotonPoner
                puesta={puesta}
                nombre={r.nombreCorto}
                alTocar={() => alAlternar(r, puesta)}
                deshabilitado={ocupado}
              />
            }
          />
        );
      })}
      {resultados.length > visibles.length ? (
        <li className="px-1 pt-2 text-pie text-texto-secundario">
          Hay más: afina la búsqueda con la medida o la clave.
        </li>
      ) : null}
    </ul>
  );
}

/** Barra de acciones siempre a la mano, al pie del editor y de cada paso de «Crear sistema». */
export function BarraInferior({
  arriba,
  aviso,
  children,
}: {
  /** Avisos de lo que se acaba de guardar o del error. */
  arriba?: ReactNode;
  /** Lo que impide seguir, en llano. */
  aviso?: string | null;
  /** Sin botones, solo deja a la vista los avisos. */
  children?: ReactNode;
}) {
  return (
    <div className="sticky bottom-[calc(-7rem-env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-col gap-2 bg-[linear-gradient(to_bottom,transparent,var(--color-fondo)_1rem)] px-4 pt-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:bottom-0 lg:mx-0 lg:px-0">
      {arriba}
      {children ? (
        <div className="flex flex-wrap items-center gap-2">
          <span
            role="status"
            className="w-full min-w-0 text-pie font-semibold text-naranja-texto empty:hidden sm:w-auto sm:flex-1"
          >
            {aviso}
          </span>
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** Encabezado plegable de un apartado (Más, Qué incluye, vistas previas). */
export function Plegable({
  abierto,
  alAlternar,
  titulo,
  icono,
  controla,
}: {
  abierto: boolean;
  alAlternar: () => void;
  titulo: ReactNode;
  icono?: Parameters<typeof Icono>[0]["nombre"];
  controla: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={abierto}
      aria-controls={controla}
      onClick={alAlternar}
      className="flex min-h-[3.25rem] w-full items-center gap-3 px-4 text-left text-cuerpo font-semibold text-texto focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60"
    >
      {icono ? (
        <Icono nombre={icono} tamano={19} grosor={2.2} className="shrink-0 text-acento" />
      ) : null}
      <span className="flex-1">{titulo}</span>
      <Icono
        nombre="chevron-derecha"
        tamano={17}
        grosor={2.6}
        className={clases(
          "shrink-0 text-texto-cuaternario transition-transform duration-(--duracion-media) ease-resorte motion-reduce:transition-none",
          abierto && "rotate-90",
        )}
      />
    </button>
  );
}

/** «· Ortomédica» o «· no contratada este año» (solo si hay algún contrato cargado). */
export function textoContratada(quien: { mapa: MapaContratadas; hay: boolean }, clave: string) {
  if (!quien.hay) return null;
  const c = quien.mapa.get(clave);
  return c ? (
    <span> · {c.empresa}</span>
  ) : (
    <span className="text-naranja-texto"> · no contratada este año</span>
  );
}
