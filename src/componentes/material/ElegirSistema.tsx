"use client";

import { useMemo, useState } from "react";
import { Icono } from "@/componentes/ui";
import type { QuienTrae } from "@/lib/datos/material/pedido";
import { buscarEnSistemas, sugeridosPara, sugeridosPorDiagnostico } from "@/lib/material/pedido";
import { agruparPorRegion, nombreDeRegion, type FilaSistema } from "@/lib/material/sistemas";
import { CampoBuscar, useBusqueda } from "./Buscador";
import type { FuentesDePedir } from "./fuentes";

const A_LA_VISTA = 4;

/**
 * Elegir el sistema de una opción: primero los de la operación (CIE-9) o, sin ella, los del
 * diagnóstico; luego por nombre, por pieza,
 * por clave o por región; al final, «Material a medida».
 */
export function ElegirSistema({
  sistemas,
  error,
  cie9,
  contexto,
  yaElegidos,
  quienTrae,
  buscar,
  abriendo,
  alElegir,
  alMedida,
}: {
  /** null: todavía se leen. */
  sistemas: FilaSistema[] | null;
  error: string | null;
  cie9: string | null;
  /** Diagnóstico y operación: para poner primero los de ese hueso. */
  contexto: string;
  yaElegidos: ReadonlySet<string>;
  quienTrae: QuienTrae | null;
  buscar: FuentesDePedir["buscarSistemas"];
  /** El que se está abriendo. */
  abriendo: string | null;
  alElegir: (s: FilaSistema) => void;
  alMedida: () => void;
}) {
  const [texto, setTexto] = useState("");
  const [todosSug, setTodosSug] = useState(false);
  const [porRegion, setPorRegion] = useState(false);
  const [region, setRegion] = useState<string | null>(null);
  const b = useBusqueda(texto, buscar);

  const libres = useMemo(
    () => (sistemas ?? []).filter((s) => !yaElegidos.has(s.id)),
    [sistemas, yaElegidos],
  );
  const { sugeridos, titulo } = useMemo(() => {
    const deOperacion = sugeridosPara(libres, cie9, contexto);
    return deOperacion.length
      ? { sugeridos: deOperacion, titulo: `Para esta operación · ${cie9}` }
      : { sugeridos: sugeridosPorDiagnostico(libres, contexto), titulo: "Para este diagnóstico" };
  }, [libres, cie9, contexto]);
  const regiones = useMemo(() => agruparPorRegion(libres), [libres]);
  // Lo que ya se tiene sale al instante; lo que se busca por pieza o clave llega de la base.
  const hallados = useMemo(() => {
    if (!texto.trim()) return [];
    const aqui = buscarEnSistemas(libres, texto);
    const ids = new Set(aqui.map((s) => s.id));
    const libre = new Set(libres.map((s) => s.id));
    return [...aqui, ...(b.lista ?? []).filter((s) => !ids.has(s.id) && libre.has(s.id))];
  }, [libres, texto, b.lista]);

  const fila = (s: FilaSistema) => {
    const empresas = quienTrae?.sistemas[s.id];
    return (
      <button
        key={s.id}
        type="button"
        className="mto-fila"
        data-sistema={s.nombre}
        disabled={abriendo !== null}
        aria-busy={abriendo === s.id || undefined}
        onClick={() => alElegir(s)}
      >
        <span className="mto-cr">
          <b>{s.nombre}</b>
          {s.para ? <small>{s.para[0].toLocaleUpperCase("es-MX") + s.para.slice(1)}</small> : null}
          {quienTrae ? (
            <small className="mto-prov">{empresas?.join(" y ") || "Sin proveedor este año"}</small>
          ) : null}
        </span>
        <Icono nombre="chevron-derecha" tamano={15} />
      </button>
    );
  };

  return (
    <div data-elegir-sistema="">
      <CampoBuscar
        valor={texto}
        alCambiar={setTexto}
        marcador="Busca: DHS, clavo, obenque…"
        etiqueta="Buscar sistema"
      />
      {error ? <p className="mto-error mto-vacio">{error}</p> : null}
      {texto.trim() ? (
        <div className="mto-lista" aria-live="polite">
          {hallados.slice(0, 8).map(fila)}
          {!hallados.length ? (
            <p className="mto-vacio mx-2">
              {sistemas === null || (b.activa && b.lista === null)
                ? "Buscando…"
                : "Ningún sistema con ese nombre. Prueba con otra palabra o usa «Material a medida»."}
            </p>
          ) : null}
        </div>
      ) : (
        <>
          {sugeridos.length ? <p className="mto-mini">{titulo}</p> : null}
          <div className="mto-lista">
            {sistemas === null && !error ? <p className="mto-vacio mx-2">Cargando…</p> : null}
            {(todosSug ? sugeridos : sugeridos.slice(0, A_LA_VISTA)).map(fila)}
            {sugeridos.length > A_LA_VISTA && !todosSug ? (
              <button
                type="button"
                className="mto-fila"
                data-accion=""
                onClick={() => setTodosSug(true)}
              >
                Ver {sugeridos.length - A_LA_VISTA} más
              </button>
            ) : null}
            {regiones.length ? (
              <button
                type="button"
                className="mto-fila"
                data-accion=""
                aria-expanded={porRegion}
                onClick={() => setPorRegion(!porRegion)}
              >
                <span className="mto-cr">Ver todos, por región</span>
                <Icono nombre="chevron-abajo" tamano={16} />
              </button>
            ) : null}
            {porRegion
              ? regiones.map((g) => {
                  const abierta = region === g.region;
                  return (
                    <div key={g.region} className="mto-region">
                      <button
                        type="button"
                        className="mto-fila"
                        aria-expanded={abierta}
                        onClick={() => setRegion(abierta ? null : g.region)}
                      >
                        <span className="mto-cr">{nombreDeRegion(g.region)}</span>
                        <small>{g.sistemas.length}</small>
                        <Icono nombre="chevron-abajo" tamano={15} />
                      </button>
                      {abierta ? <div className="mto-region">{g.sistemas.map(fila)}</div> : null}
                    </div>
                  );
                })
              : null}
          </div>
        </>
      )}
      <div className="mto-lista">
        <button type="button" className="mto-fila" data-a-medida="" onClick={alMedida}>
          <i className="mto-mas">
            <Icono nombre="mas" tamano={16} grosor={2.4} />
          </i>
          <span className="mto-cr">
            <b>Material a medida</b>
            <small>Escoges las piezas del catálogo</small>
          </span>
          <Icono nombre="chevron-derecha" tamano={15} />
        </button>
      </div>
    </div>
  );
}
