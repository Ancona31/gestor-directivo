"use client";

import { useState } from "react";
import { Boton, Icono, Insignia } from "@/componentes/ui";
import type { CategoriaMaterial } from "@/lib/material/claves";
import type { CategoriaConConteo, ResultadoClave } from "@/lib/material/lectura";
import type { PiezaDelCatalogo } from "@/lib/material/sistemas";
import { useBusquedaClaves } from "../claves/useBusquedaClaves";
import { BotonPoner, CampoBusqueda, FilaPieza } from "./piezas";

/** Cuántas claves de una categoría se ven antes de «Ver más». */
const POR_PAGINA = 25;

export function Paso({ n, texto }: { n: number; texto?: string }) {
  return (
    <p className="inline-flex items-center gap-1.5 px-1 text-pie font-semibold text-texto-secundario">
      <span
        aria-hidden="true"
        className="inline-grid size-5 place-items-center rounded-full bg-acento-solido text-leyenda-2 text-sobre-acento"
      >
        {n}
      </span>
      <span>
        <span className="sr-only">Paso {n} </span>de 3{texto ? ` · ${texto}` : ""}
      </span>
    </p>
  );
}

/**
 * «Nuevo sistema», en embudo (maqueta material-configuracion.html): 1. ¿De dónde tomamos las
 * piezas? («De un grupo del contrato» llega con Proveedores y contratos: se ve, «Próximamente»);
 * 2. ¿Qué piezas lleva? (buscador del catálogo y categorías; se tocan). El paso 3 es el editor.
 */
export function NuevoSistema({
  categorias,
  elegidas,
  alCambiarElegidas,
  paso,
  alCambiarPaso,
  alSeguir,
  alCancelar,
}: {
  categorias: CategoriaConConteo[];
  elegidas: PiezaDelCatalogo[];
  alCambiarElegidas: (p: PiezaDelCatalogo[]) => void;
  paso: "origen" | "catalogo";
  alCambiarPaso: (p: "origen" | "catalogo") => void;
  alSeguir: () => void;
  alCancelar: () => void;
}) {
  if (paso === "origen")
    return (
      <div className="flex flex-col gap-3">
        <Paso n={1} />
        <h2 className="px-1 text-titulo-2 font-bold text-texto">¿De dónde tomamos las piezas?</h2>
        <div className="flex flex-col gap-2.5">
          <div
            aria-disabled="true"
            className="esquina-continua flex min-h-[4.5rem] items-center gap-3.5 rounded-grupo bg-superficie px-4 py-3 text-left shadow-tarjeta"
          >
            <span
              aria-hidden="true"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-relleno text-texto-secundario"
            >
              <Icono nombre="documento" tamano={22} grosor={2} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-cuerpo font-semibold text-texto-secundario">
                De un grupo del contrato
              </span>
              <span className="text-subencabezado text-texto-secundario">
                Llega armado con las piezas del grupo. Sin contrato cargado: llega con Proveedores y
                contratos.
              </span>
            </span>
            <Insignia tono="gris" className="shrink-0">
              Próximamente
            </Insignia>
          </div>
          <button
            type="button"
            onClick={() => alCambiarPaso("catalogo")}
            className="esquina-continua boton-resorte flex min-h-[4.5rem] items-center gap-3.5 rounded-grupo bg-superficie px-4 py-3 text-left shadow-tarjeta focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco active:bg-superficie-presionada [@media(hover:hover)]:hover:bg-superficie-presionada/60"
          >
            <span
              aria-hidden="true"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-acento-suave text-acento"
            >
              <Icono nombre="etiqueta" tamano={22} grosor={2} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-cuerpo font-semibold text-texto">Del catálogo</span>
              <span className="text-subencabezado text-texto-secundario">
                Buscas como la pides y vas tocando las piezas que lleva.
              </span>
            </span>
            <Icono
              nombre="chevron-derecha"
              tamano={17}
              grosor={2.6}
              className="shrink-0 text-texto-cuaternario"
            />
          </button>
        </div>
        <div className="flex justify-end pt-2">
          <Boton variante="gris" onClick={alCancelar}>
            Cancelar
          </Boton>
        </div>
      </div>
    );
  return (
    <ElegirDelCatalogo
      categorias={categorias}
      elegidas={elegidas}
      alCambiar={alCambiarElegidas}
      alVolver={() => alCambiarPaso("origen")}
      alSeguir={alSeguir}
    />
  );
}

function ElegirDelCatalogo({
  categorias,
  elegidas,
  alCambiar,
  alVolver,
  alSeguir,
}: {
  categorias: CategoriaConConteo[];
  elegidas: PiezaDelCatalogo[];
  alCambiar: (p: PiezaDelCatalogo[]) => void;
  alVolver: () => void;
  alSeguir: () => void;
}) {
  const [texto, setTexto] = useState("");
  const [categoria, setCategoria] = useState<CategoriaMaterial | null>(null);
  const [paginas, setPaginas] = useState(1);
  const busqueda = useBusquedaClaves(texto, texto.trim() ? null : categoria);
  const puestas = new Set(elegidas.map((p) => p.clave));
  const alternar = (r: ResultadoClave, puesta: boolean) =>
    alCambiar(
      puesta
        ? elegidas.filter((p) => p.clave !== r.clave)
        : [...elegidas, { clave: r.clave, nombreCorto: r.nombreCorto, tipoClave: r.tipo }],
    );
  const resultados = busqueda.resultados;
  const limite = texto.trim() ? 12 * paginas : POR_PAGINA * paginas;

  return (
    <div className="flex flex-col gap-4">
      <Paso n={2} texto="Toca las piezas que lleva" />
      <div className="esquina-continua flex flex-col gap-3 rounded-grupo bg-superficie px-4 pt-3.5 pb-4 shadow-tarjeta">
        <h2 className="text-titulo-2 font-bold text-texto">¿Qué piezas lleva?</h2>
        <CampoBusqueda
          valor={texto}
          alCambiar={(v) => {
            setTexto(v);
            setPaginas(1);
          }}
          etiqueta="Buscar piezas del catálogo"
          marcador="Busca: cortical 3.5, DHS…"
          grande
        />
      </div>

      {elegidas.length ? (
        <section aria-label="Piezas elegidas" className="flex flex-wrap gap-2">
          {elegidas.map((p) => (
            <span
              key={p.clave}
              className="inline-flex min-h-9 items-center gap-0.5 rounded-full bg-acento-suave py-0.5 pr-0.5 pl-3 text-subencabezado font-semibold text-acento"
            >
              {p.nombreCorto}
              <button
                type="button"
                onClick={() => alCambiar(elegidas.filter((x) => x.clave !== p.clave))}
                aria-label={`Quitar ${p.nombreCorto}`}
                title="Quitar"
                className="relative inline-flex size-8 items-center justify-center rounded-full after:absolute after:-inset-1.5 after:content-[''] focus-visible:outline-3 focus-visible:outline-foco"
              >
                <Icono nombre="cruz" tamano={13} grosor={2.6} />
              </button>
            </span>
          ))}
        </section>
      ) : null}

      {texto.trim() || categoria ? (
        <section className="flex flex-col gap-2" aria-label={categoria ?? "Resultados"}>
          {!texto.trim() && categoria ? (
            <div className="flex flex-col gap-0.5 px-1">
              <button
                type="button"
                onClick={() => {
                  setCategoria(null);
                  setPaginas(1);
                }}
                className="-ml-1 inline-flex min-h-11 w-fit items-center gap-1 rounded-[10px] px-1 text-cuerpo text-acento focus-visible:outline-3 focus-visible:outline-foco active:opacity-50"
              >
                <Icono nombre="chevron-derecha" tamano={17} grosor={2.6} className="rotate-180" />
                Categorías
              </button>
              <h3 className="text-titulo-3 font-bold text-texto">{categoria}</h3>
            </div>
          ) : null}
          <div className="esquina-continua rounded-grupo bg-superficie px-3 py-1 shadow-tarjeta">
            {busqueda.error ? (
              <p className="py-3 text-pie font-semibold text-rojo-texto" role="alert">
                {busqueda.error}
              </p>
            ) : !busqueda.activa ? (
              <p className="py-3 text-pie text-texto-secundario">Escribe un poco más.</p>
            ) : resultados === null ? (
              <p className="py-3 text-pie text-texto-secundario" role="status">
                Buscando…
              </p>
            ) : resultados.length === 0 ? (
              <p className="py-3 text-pie text-texto-secundario" role="status">
                Sin resultados. Prueba con otra palabra, la medida o la clave.
              </p>
            ) : (
              <ul
                role="list"
                aria-label="Piezas del catálogo"
                className="flex list-none flex-col pl-0"
              >
                {resultados.slice(0, limite).map((r) => {
                  const puesta = puestas.has(r.clave);
                  return (
                    <FilaPieza
                      key={r.clave}
                      nombre={r.nombreCorto}
                      detalle={r.clave}
                      accion={
                        <BotonPoner
                          puesta={puesta}
                          nombre={r.nombreCorto}
                          alTocar={() => alternar(r, puesta)}
                        />
                      }
                    />
                  );
                })}
                {resultados.length > limite ? (
                  <li className="border-t border-separador">
                    <button
                      type="button"
                      onClick={() => setPaginas((n) => n + 1)}
                      className="flex min-h-11 w-full items-center justify-center text-subencabezado font-semibold text-acento focus-visible:outline-3 focus-visible:outline-foco"
                    >
                      Ver más ({resultados.length - limite})
                    </button>
                  </li>
                ) : null}
              </ul>
            )}
          </div>
        </section>
      ) : (
        <section aria-labelledby="sistemas-categorias" className="flex flex-col gap-2">
          <h3
            id="sistemas-categorias"
            className="px-1 text-pie font-semibold text-texto-secundario"
          >
            O entra por categoría
          </h3>
          <ul role="list" className="grid list-none grid-cols-2 gap-2 pl-0">
            {categorias.map((c) => (
              <li key={c.categoria} className="flex">
                <button
                  type="button"
                  onClick={() => {
                    setCategoria(c.categoria);
                    setPaginas(1);
                  }}
                  aria-label={`${c.categoria}: ${c.claves} claves`}
                  className="esquina-continua boton-resorte flex min-h-[4.5rem] w-full flex-col items-start justify-between gap-2 rounded-[14px] bg-superficie px-3.5 py-3 text-left shadow-tarjeta focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco active:bg-superficie-presionada [@media(hover:hover)]:hover:bg-superficie-presionada/60"
                >
                  <span className="text-subencabezado font-semibold text-texto">{c.categoria}</span>
                  <span className="text-pie text-texto-secundario tabular-nums">{c.claves}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="sticky bottom-[calc(-7rem-env(safe-area-inset-bottom))] z-10 lg:bottom-0 -mx-4 flex flex-wrap items-center gap-2 bg-[linear-gradient(to_bottom,transparent,var(--color-fondo)_1rem)] px-4 pt-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:mx-0 lg:px-0">
        <span className="w-full text-pie text-texto-secundario sm:mr-auto sm:w-auto" role="status">
          {elegidas.length} {elegidas.length === 1 ? "pieza elegida" : "piezas elegidas"}
        </span>
        <Boton variante="gris" onClick={alVolver} className="flex-1 sm:flex-none">
          Atrás
        </Boton>
        <Boton
          variante="primario"
          onClick={alSeguir}
          disabled={!elegidas.length}
          className="min-w-32 flex-1 sm:flex-none"
        >
          Seguir{elegidas.length ? ` (${elegidas.length})` : ""}
        </Boton>
      </div>
    </div>
  );
}
