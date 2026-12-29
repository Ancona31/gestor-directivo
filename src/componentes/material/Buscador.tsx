"use client";

import { useEffect, useRef, useState } from "react";
import { Icono } from "@/componentes/ui";
import type { Resultado } from "@/lib/datos/material/comun";
import { consultaSuficiente, normalizarConsulta } from "@/lib/material/claves";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { SIN_CONEXION } from "./fuentes";
import { InsigniaPropia } from "./InsigniaPropia";

const ESPERA_MS = 220;

/**
 * Pregunta al servidor con una espera breve al teclear. Solo devuelve lo de la consulta vigente: una
 * respuesta vieja que llega tarde no pisa a la nueva.
 */
export function useBusqueda<T>(
  texto: string,
  buscar: (q: string) => Promise<Resultado<T[]>>,
): { q: string; activa: boolean; lista: T[] | null; error: string | null } {
  const q = normalizarConsulta(texto);
  const activa = consultaSuficiente(q);
  const fuente = useRef(buscar);
  useEffect(() => {
    fuente.current = buscar;
  });
  const [r, setR] = useState<{ q: string; lista: T[]; error: string | null } | null>(null);
  useEffect(() => {
    if (!activa) return;
    let vigente = true;
    const t = window.setTimeout(() => {
      void fuente
        .current(q)
        .catch(siFallaLaAccion(SIN_CONEXION))
        .then((x) => {
          if (vigente)
            setR(x.ok ? { q, lista: x.valor, error: null } : { q, lista: [], error: x.error });
        });
    }, ESPERA_MS);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [q, activa]);
  const vigente = activa && r?.q === q ? r : null;
  return { q, activa, lista: vigente?.lista ?? null, error: vigente?.error ?? null };
}

export function CampoBuscar({
  valor,
  alCambiar,
  marcador,
  etiqueta,
  enfocar,
}: {
  valor: string;
  alCambiar: (v: string) => void;
  marcador: string;
  etiqueta: string;
  /** Al aparecer porque alguien lo pidió, recibe el foco. */
  enfocar?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (enfocar) ref.current?.focus();
  }, [enfocar]);
  return (
    <div className="mto-bus" role="search">
      <Icono nombre="lupa" tamano={18} />
      <input
        ref={ref}
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        placeholder={marcador}
        aria-label={etiqueta}
      />
      {valor ? (
        <button
          type="button"
          className="mto-icono"
          aria-label="Borrar la búsqueda"
          onClick={() => {
            alCambiar("");
            ref.current?.focus();
          }}
        >
          <Icono nombre="cruz" tamano={14} grosor={2.4} />
        </button>
      ) : null}
    </div>
  );
}

/** «Agregar del catálogo»: busca por nombre o clave y un toque agrega. */
export function BuscadorDePiezas<T extends { clave: string; propia?: boolean }>({
  buscar,
  nombre,
  ya,
  alElegir,
  enfocar,
}: {
  buscar: (q: string) => Promise<Resultado<T[]>>;
  nombre: (p: T) => string;
  /** Claves que ya están (no se ofrecen). */
  ya?: ReadonlySet<string>;
  alElegir: (p: T) => void;
  enfocar?: boolean;
}) {
  const [texto, setTexto] = useState("");
  const b = useBusqueda(texto, buscar);
  const lista = b.lista?.filter((p) => !ya?.has(p.clave)) ?? null;
  return (
    <div>
      <CampoBuscar
        valor={texto}
        alCambiar={setTexto}
        marcador="Busca la pieza: cortical 4.5, Kirschner…"
        etiqueta="Buscar pieza en el catálogo"
        enfocar={enfocar}
      />
      {b.activa ? (
        <div className="mto-lista" aria-live="polite">
          {lista === null ? (
            <p className="mto-vacio mx-2">Buscando…</p>
          ) : lista.length ? (
            lista.slice(0, 6).map((p) => (
              <button
                key={p.clave}
                type="button"
                className="mto-fila"
                data-clave={p.clave}
                onClick={() => {
                  alElegir(p);
                  setTexto("");
                }}
              >
                <span className="mto-cr">
                  <b>{nombre(p)}</b>
                  <small>{p.clave}</small>
                  {p.propia ? <InsigniaPropia /> : null}
                </span>
                <i className="mto-mas">
                  <Icono nombre="mas" tamano={15} grosor={2.4} />
                </i>
              </button>
            ))
          ) : (
            <p className="mto-vacio mx-2">
              {b.error ??
                "Sin resultados. Prueba con otra palabra. Si no está, la jefatura la puede agregar al catálogo."}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
