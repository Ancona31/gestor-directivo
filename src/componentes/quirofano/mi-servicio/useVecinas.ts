"use client";

import { useCallback, useEffect, useRef } from "react";
import type { SemanaMs, VecinasMs } from "@/lib/datos/quirofano/mi-servicio/carga";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { ocupacionesEnCurso } from "@/lib/navegacion/momento-seguro";

/** La pantalla quieta ese rato antes de adelantar: ni la carga inicial ni lo que se toca esperan. */
const CALMA = 2_000;

/**
 * La semana anterior y la siguiente de `lunes`, leídas por adelantado y guardadas solo en la memoria de
 * esta pantalla. Con cada lectura nueva (`sello`: alguien cambió algo, se guardó, se pasó de semana) se
 * tira lo guardado y se vuelve a pedir; si la huella dice que nada cambió, sirve lo de antes. Quien la
 * abre la enseña como «Actualizando…» y la vuelve a leer: nunca es la última palabra.
 *
 * Se pide por su ruta y no con una acción: las acciones hacen fila, y un guardado no debe esperar a esto.
 */
export function useVecinas(lunes: string | null, sello: string) {
  /** Lo último leído; `sirve`: nada ha cambiado desde entonces, que se sepa. */
  const memoria = useRef<{ vecinas: VecinasMs | null; sirve: boolean }>({
    vecinas: null,
    sirve: false,
  });
  useEffect(() => {
    memoria.current.sirve = false;
    if (!lunes) return;
    const corte = new AbortController();
    let espera = 0;
    const alRato = () => {
      espera = window.setTimeout(() => void pedir(), CALMA);
    };
    const pedir = async () => {
      if (ocupacionesEnCurso().envio > 0 || document.visibilityState !== "visible") return alRato();
      const { vecinas } = memoria.current;
      const q = new URLSearchParams({ lunes });
      if (vecinas?.lunes === lunes) q.set("huella", vecinas.huella);
      const r = await fetch(`/api/quirofano/mi-servicio/vecinas?${q}`, {
        cache: "no-store",
        signal: corte.signal,
      })
        .then((x) => (x.ok ? (x.json() as Promise<VecinasMs | { igual: true }>) : null))
        .catch(fallaDeAccionCallada);
      if (corte.signal.aborted || !r) return;
      // Se empezó a guardar algo mientras se leía: pudo quedar atrás.
      if (ocupacionesEnCurso().envio > 0) return alRato();
      memoria.current = { vecinas: "igual" in r ? vecinas : r, sirve: true };
    };
    alRato();
    return () => {
      corte.abort();
      window.clearTimeout(espera);
    };
  }, [lunes, sello]);

  /** Esa semana, si está en memoria y nada se está guardando. */
  return useCallback((l: string): SemanaMs | null => {
    const { vecinas, sirve } = memoria.current;
    if (!sirve || ocupacionesEnCurso().envio > 0) return null;
    return vecinas?.semanas.find((s) => s.lectura.lunes === l) ?? null;
  }, []);
}
