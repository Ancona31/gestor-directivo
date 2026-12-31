"use client";

import { useEffect, useState } from "react";
import {
  consultaSuficiente,
  normalizarConsulta,
  type CategoriaMaterial,
} from "@/lib/material/claves";
import type { ResultadoClave } from "@/lib/material/lectura";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { buscarClaves } from "../acciones";
import { soloLeer } from "@/lib/navegacion/fila";

/** Espera breve al teclear antes de preguntar al servidor (como el buscador de diagnósticos). */
export const ESPERA_BUSQUEDA_MS = 220;

export interface EstadoBusqueda {
  /** ¿Hay algo que buscar? (texto suficiente o una categoría). */
  activa: boolean;
  /** Resultados de la consulta ACTUAL; null mientras llegan. */
  resultados: ResultadoClave[] | null;
  error: string | null;
}

/**
 * Búsqueda en el servidor (app.buscar_claves_material) con espera breve al teclear. Solo se muestra
 * lo que corresponde a la consulta vigente: una respuesta vieja que llega tarde no pisa a la nueva.
 * `recarga` vuelve a preguntar (tras guardar un nombre, por ejemplo).
 */
export function useBusquedaClaves(
  texto: string,
  categoria: CategoriaMaterial | null = null,
  recarga = 0,
): EstadoBusqueda {
  const q = normalizarConsulta(texto);
  const activa = categoria !== null || consultaSuficiente(q);
  const llave = `${categoria ?? ""}|${q}|${recarga}`;
  const [respuesta, setRespuesta] = useState<{
    llave: string;
    resultados: ResultadoClave[];
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!activa) return;
    let vigente = true;
    const id = window.setTimeout(
      () => {
        void soloLeer(buscarClaves, q, categoria)
          .catch(siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })))
          .then((r) => {
            if (!vigente) return;
            setRespuesta(
              r.ok
                ? { llave, resultados: r.valor, error: null }
                : { llave, resultados: [], error: r.error },
            );
          });
      },
      // Una categoría o una recarga no esperan: no es tecleo.
      q && categoria === null ? ESPERA_BUSQUEDA_MS : 0,
    );
    return () => {
      vigente = false;
      window.clearTimeout(id);
    };
  }, [activa, q, categoria, llave]);

  // Tras una recarga, lo anterior de la MISMA consulta sigue a la vista hasta que llega lo nuevo.
  const base = `${categoria ?? ""}|${q}|`;
  const vigente = respuesta?.llave.startsWith(base) ? respuesta : null;
  return {
    activa,
    resultados: activa ? (vigente?.resultados ?? null) : null,
    error: activa ? (vigente?.error ?? null) : null,
  };
}
