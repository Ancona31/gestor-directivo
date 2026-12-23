"use client";

import { useEffect, useState } from "react";
import type { DiagnosticoIngreso } from "@/lib/datos/censo/ingreso";
import { consultaBuscable, ESPERA_BUSQUEDA_MS } from "@/lib/dominio/busqueda-cie";

/**
 * Buscador de diagnósticos CIE-10 de Piso (embudo de ingreso y «Corregir diagnóstico») sobre
 * /api/censo/diagnosticos. Al seguir escribiendo, la petición vieja se cancela (y su respuesta, si
 * llega, se ignora): nunca hacen fila ni pisa una respuesta vieja a la nueva.
 */
const RUTA = "/api/censo/diagnosticos";

async function pedir(q: string, senal: AbortSignal): Promise<DiagnosticoIngreso[]> {
  const r = await fetch(q ? `${RUTA}?q=${encodeURIComponent(q)}` : RUTA, {
    signal: senal,
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  const cuerpo = (await r.json().catch(() => null)) as
    { ok: true; valor: DiagnosticoIngreso[] } | { ok: false } | null;
  if (!r.ok || !cuerpo?.ok) throw new Error("No se pudo buscar el diagnóstico.");
  return cuerpo.valor;
}

interface Respuesta {
  q: string;
  valor: DiagnosticoIngreso[] | null;
  error: boolean;
}

/**
 * Resultados de lo escrito. `consulta` es null mientras sea muy corto para buscar (texto desde 3
 * letras, código desde 2); entonces `resultados` es null. Mientras llega la respuesta nueva se
 * conservan los resultados anteriores (como antes: la lista no parpadea).
 */
export function useBuscadorDiagnosticos(texto: string): {
  consulta: string | null;
  resultados: DiagnosticoIngreso[] | null;
  error: boolean;
} {
  const consulta = consultaBuscable(texto);
  const [respuesta, setRespuesta] = useState<Respuesta | null>(null);
  useEffect(() => {
    if (!consulta) return;
    const control = new AbortController();
    const id = window.setTimeout(() => {
      pedir(consulta, control.signal)
        .then((valor) => {
          if (!control.signal.aborted) setRespuesta({ q: consulta, valor, error: false });
        })
        .catch(() => {
          if (!control.signal.aborted)
            setRespuesta((antes) => ({ q: consulta, valor: antes?.valor ?? null, error: true }));
        });
    }, ESPERA_BUSQUEDA_MS);
    return () => {
      window.clearTimeout(id);
      control.abort();
    };
  }, [consulta]);
  return consulta
    ? { consulta, resultados: respuesta?.valor ?? null, error: respuesta?.error ?? false }
    : { consulta: null, resultados: null, error: false };
}

/** «Frecuentes» del servicio de la sesión, leídos una vez mientras `activo` (null hasta llegar). */
export function useDiagnosticosFrecuentes(activo: boolean): DiagnosticoIngreso[] | null {
  const [frecuentes, setFrecuentes] = useState<DiagnosticoIngreso[] | null>(null);
  const pedidos = activo && frecuentes === null;
  useEffect(() => {
    if (!pedidos) return;
    const control = new AbortController();
    pedir("", control.signal)
      .then((valor) => {
        if (!control.signal.aborted) setFrecuentes(valor);
      })
      .catch(() => {
        // Sin frecuentes, el buscador sigue sirviendo: no se avisa.
      });
    return () => control.abort();
  }, [pedidos]);
  return frecuentes;
}
