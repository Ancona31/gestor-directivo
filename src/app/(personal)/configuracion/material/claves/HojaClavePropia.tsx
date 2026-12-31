"use client";

import { useEffect, useRef, useState } from "react";
import { Aviso, Boton, Campo, Hoja } from "@/componentes/ui";
import {
  claveDeMaterial,
  CLAVE_PROPIA_MAX,
  DESCRIPCION_PROPIA_MAX,
  DESCRIPCION_PROPIA_MIN,
  limpiarTexto,
} from "@/lib/material/claves";
import type { ClaveParecida } from "@/lib/material/lectura";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { clavesParecidas } from "../acciones";
import { soloLeer } from "@/lib/navegacion/fila";

/** Espera breve al teclear antes de comparar con lo que ya existe. */
const ESPERA_MS = 250;

export interface ClavePorAgregar {
  clave: string;
  descripcion: string;
  /** Las parecidas que se enseñaron y son otra pieza. */
  vistas: string[];
  /** La misma mientras no cambie nada de lo anterior: repetir no agrega dos veces. */
  guardado: string;
}

/**
 * «Clave personalizada» (maqueta aprobada por Ángel, 29-dic-2026): la clave que usa el servicio y qué pieza es. Mientras se
 * escribe compara con lo que ya existe; la misma clave o la misma pieza no se agregan, y una parecida se enseña antes.
 */
export function HojaClavePropia({
  inicial,
  alCerrar,
  alAgregar,
  alUsar,
  ocupado,
  error,
  recarga,
}: {
  inicial: { clave: string; descripcion: string };
  alCerrar: () => void;
  alAgregar: (c: ClavePorAgregar) => void;
  /** «Es esta»: no se agrega nada y se abre la que ya existe. */
  alUsar: (clave: string) => void;
  ocupado: boolean;
  error: string | null;
  /** Cambia si la base rechazó: se vuelve a comparar. */
  recarga: number;
}) {
  const [clave, setClave] = useState(inicial.clave);
  const [descripcion, setDescripcion] = useState(inicial.descripcion);
  const [vuelta, setVuelta] = useState(0);
  const [respuesta, setRespuesta] = useState<{
    llave: string;
    lista: ClaveParecida[];
    error: string | null;
  } | null>(null);
  const envio = useRef({ de: "", guardado: "" });

  const c = limpiarTexto(clave);
  const d = limpiarTexto(descripcion);
  const llave = JSON.stringify([c, d, recarga, vuelta]);
  const hay = c !== "" || d !== "";

  useEffect(() => {
    if (!hay) return;
    let vigente = true;
    const t = window.setTimeout(() => {
      void soloLeer(clavesParecidas, c, d)
        .catch(siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })))
        .then((r) => {
          if (vigente)
            setRespuesta(
              r.ok ? { llave, lista: r.valor, error: null } : { llave, lista: [], error: r.error },
            );
        });
    }, ESPERA_MS);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [hay, c, d, llave]);

  const actual = respuesta?.llave === llave ? respuesta : null;
  // Lo anterior sigue a la vista mientras llega lo nuevo (no parpadea), pero no deja agregar.
  const lista = hay ? (respuesta?.lista ?? []) : [];
  const igual = lista.filter((p) => p.motivo === "clave");
  const misma = lista.filter((p) => p.motivo === "misma");
  const parecidas = lista.filter((p) => p.motivo === "parecida");
  const impide = igual.length > 0 || misma.length > 0;
  const claveMala = c.length > 1 && claveDeMaterial(c) === null;
  const sePuede =
    actual !== null &&
    actual.error === null &&
    !impide &&
    claveDeMaterial(c) !== null &&
    d.length >= DESCRIPCION_PROPIA_MIN;

  function agregar() {
    if (!sePuede || ocupado) return;
    const vistas = parecidas.map((p) => p.clave);
    const de = JSON.stringify([c, d, vistas]);
    if (envio.current.de !== de) envio.current = { de, guardado: crypto.randomUUID() };
    alAgregar({ clave: c, descripcion: d, vistas, guardado: envio.current.guardado });
  }

  const opciones = (ps: ClaveParecida[]) => (
    <ul role="list" className="mt-2 flex list-none flex-col gap-2 pl-0">
      {ps.map((p) => (
        <li
          key={p.clave}
          className="esquina-continua flex flex-wrap items-center gap-3 rounded-[12px] bg-relleno px-3.5 py-2.5"
        >
          <span className="flex min-w-0 flex-1 basis-40 flex-col">
            <span className="text-subencabezado font-semibold break-words text-texto">
              {p.nombre}
            </span>
            <span className="text-pie text-texto-secundario tabular-nums">
              {p.clave}
              {p.propia ? " · Propia del servicio" : null}
            </span>
          </span>
          <Boton
            variante="tintado"
            tamano="compacto"
            onClick={() => alUsar(p.clave)}
            aria-label={`Es esta: ${p.nombre}, ${p.clave}`}
          >
            Es esta
          </Boton>
        </li>
      ))}
    </ul>
  );

  return (
    <Hoja
      abierto
      alCerrar={alCerrar}
      titulo="Clave personalizada"
      cerrarConGesto={!hay}
      accionIzquierda={
        <Boton variante="plano" onClick={alCerrar}>
          Cancelar
        </Boton>
      }
      accionDerecha={<span />}
      acciones={
        <div className="flex w-full flex-col gap-2">
          <Boton className="w-full" disabled={!sePuede} cargando={ocupado} onClick={agregar}>
            {parecidas.length && !impide ? "Es otra pieza: agregarla" : "Agregar al catálogo"}
          </Boton>
          <p className="px-1 text-pie text-texto-secundario">
            Queda como propia del servicio. Desde ese momento todos la pueden pedir.
          </p>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Campo
          etiqueta="Clave"
          value={clave}
          onChange={(e) => setClave(e.currentTarget.value)}
          maxLength={CLAVE_PROPIA_MAX}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="La que usa el servicio, por ejemplo ORT-001"
          error={claveMala ? "Solo letras, números, puntos, guiones y diagonales." : undefined}
        />
        <Campo
          variante="area"
          etiqueta="Descripción del componente"
          value={descripcion}
          onChange={(e) => setDescripcion(e.currentTarget.value)}
          maxLength={DESCRIPCION_PROPIA_MAX}
          rows={3}
          placeholder="Qué pieza es, con su medida y material"
        />
        <div aria-live="polite" className="flex flex-col gap-3">
          {igual.length ? (
            <Aviso tono="error" titulo="Esa clave ya existe">
              No puede haber dos piezas con la misma clave.
              {opciones(igual)}
            </Aviso>
          ) : misma.length ? (
            <Aviso tono="error" titulo="Esa pieza ya tiene clave">
              No puede haber dos claves para la misma pieza.
              {opciones(misma)}
            </Aviso>
          ) : parecidas.length ? (
            <Aviso
              tono="atencion"
              titulo={parecidas.length === 1 ? "Se parece a esta" : "Se parece a estas"}
            >
              Si es la misma pieza, usa la que ya existe.
              {opciones(parecidas)}
            </Aviso>
          ) : null}
          {actual?.error ? (
            <Aviso
              tono="error"
              titulo="No se pudo comparar con lo que ya existe"
              accion={
                <Boton variante="tintado" tamano="compacto" onClick={() => setVuelta((n) => n + 1)}>
                  Reintentar
                </Boton>
              }
            >
              {actual.error}
            </Aviso>
          ) : error ? (
            <Aviso tono="error" titulo="No se agregó">
              {error}
            </Aviso>
          ) : null}
        </div>
      </div>
    </Hoja>
  );
}
