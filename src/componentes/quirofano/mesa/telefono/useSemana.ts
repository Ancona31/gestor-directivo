"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { sumarDias } from "@/lib/dominio/quirofano/dia";
import { paredEn } from "@/lib/dominio/fechas";
import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerAparte } from "@/lib/navegacion/fila";

/**
 * La semana que se ve en el teléfono: la que trajo la página (se refresca sola con el servidor) u
 * otra que se pidió con las flechas (se vuelve a leer en cada refresco). `hoy` sale del instante en
 * que la base generó la lectura (igual en el servidor y en el navegador).
 */
export function useSemana(lectura: LecturaMesa, zona: string) {
  const router = useRouter();
  const [lunes, setLunes] = useState(lectura.lunes);
  const [otra, setOtra] = useState<LecturaMesa | null>(null);
  const [cargando, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const pedida = useRef(lectura.lunes);
  const turno = useRef(0);

  const leer = useCallback(
    (l: string) =>
      iniciar(async () => {
        pedida.current = l;
        const mio = ++turno.current;
        const r = await leerAparte("semanaDeLaMesa", { lunes: l }).catch(fallaDeAccionCallada);
        if (pedida.current !== l || mio !== turno.current) return;
        if (r) {
          setOtra(r);
          setLunes(l);
          setError(null);
        } else setError("No se pudo abrir esa semana.");
      }),
    [],
  );

  // Un refresco del servidor trae la semana de la página; si se mira otra, se vuelve a leer.
  useEffect(() => {
    if (pedida.current !== lectura.lunes) leer(pedida.current);
  }, [lectura.generadoEn, lectura.lunes, leer]);

  const irA = useCallback(
    (l: string) => {
      if (l === lectura.lunes) {
        pedida.current = l;
        setLunes(l);
        setOtra(null);
        setError(null);
        return;
      }
      leer(l);
    },
    [lectura.lunes, leer],
  );

  const actual = lunes === lectura.lunes || !otra ? lectura : otra;
  const hoy = paredEn(new Date(lectura.generadoEn), zona).slice(0, 10);

  return {
    lectura: actual,
    hoy,
    cargando,
    /** Llegó la página y la otra semana a la vista todavía es la de antes. */
    atrasada: actual !== lectura && !error && actual.generadoEn < lectura.generadoEn,
    error,
    anterior: () => irA(sumarDias(actual.lunes, -7)),
    siguiente: () => irA(sumarDias(actual.lunes, 7)),
    irA,
    /** Después de escribir: datos frescos de la página (y, por el efecto, de la otra semana). */
    refrescar: () => router.refresh(),
  };
}
