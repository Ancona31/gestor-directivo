"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SemanaMs, VecinasMs } from "@/lib/datos/quirofano/mi-servicio/carga";
import { idsDe } from "@/lib/en-vivo/filtro-quirofano";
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
  /** Pidiendo ahora mismo: lo que traiga pudo quedar atrás de un cambio. */
  const pidiendo = useRef(false);
  const [tiradas, setTiradas] = useState(0);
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
      pidiendo.current = true;
      const r = await fetch(`/api/quirofano/mi-servicio/vecinas?${q}`, {
        cache: "no-store",
        signal: corte.signal,
      })
        .then((x) => (x.ok ? (x.json() as Promise<VecinasMs | { igual: true }>) : null))
        .catch(fallaDeAccionCallada);
      if (corte.signal.aborted) return;
      pidiendo.current = false;
      if (!r) return;
      // Se empezó a guardar algo mientras se leía: pudo quedar atrás.
      if (ocupacionesEnCurso().envio > 0) return alRato();
      memoria.current = { vecinas: "igual" in r ? vecinas : r, sirve: true };
    };
    alRato();
    return () => {
      corte.abort();
      pidiendo.current = false;
      window.clearTimeout(espera);
    };
  }, [lunes, sello, tiradas]);

  /** Esa semana, si está en memoria y nada se está guardando. */
  const tomar = useCallback((l: string): SemanaMs | null => {
    const { vecinas, sirve } = memoria.current;
    if (!sirve || ocupacionesEnCurso().envio > 0) return null;
    return vecinas?.semanas.find((s) => s.lectura.lunes === l) ?? null;
  }, []);

  /**
   * Cambió alguien y lo adelantado no se volvió a pedir: si sale ahí, o si cambió un día de ahí, se tira y
   * se vuelve a leer.
   */
  const tirarSi = useCallback((ids: string[], dias: string[] = []) => {
    const { vecinas } = memoria.current;
    const deAhi = vecinas?.semanas.some((s) => s.lectura.dias.some((d) => dias.includes(d)));
    const suyos = pidiendo.current || deAhi ? null : idsDe(vecinas);
    if (suyos && !ids.some((x) => suyos.has(x.toLowerCase()))) return;
    memoria.current.sirve = false;
    setTiradas((n) => n + 1);
  }, []);
  return { tomar, tirarSi };
}
