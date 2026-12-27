"use client";

import { usePathname, useSearchParams, useSelectedLayoutSegments } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  oirPuesta,
  ponerDireccion,
  sostener,
  verPuesta,
  vigente,
} from "@/lib/navegacion/direccion-propia";

const sinPuesta = () => null;

/**
 * La dirección que lleva la propia pantalla, sin navegar (por qué, en lib/navegacion/direccion-propia.ts).
 *  - `poner(url)` cambia la barra; con `nueva`, «atrás» regresa a la de antes.
 *  - `consulta`: lo que dice la barra. `useSearchParams` no se entera de lo que se puso aquí.
 *  - `siempre`: la dirección que sale de lo que se ve; se mantiene sola (el paciente del pase).
 */
export function useDireccionPropia(siempre?: string) {
  const ruta = usePathname();
  const busqueda = useSearchParams().toString();
  const deNext = busqueda ? `${ruta}?${busqueda}` : ruta;
  const puesta = useSyncExternalStore(oirPuesta, siempre ? sinPuesta : verPuesta, sinPuesta);
  const actual = vigente(puesta, deNext);
  // Avisa de cada lectura de Next, aunque su dirección sea la misma: por eso el efecto corre siempre.
  useSelectedLayoutSegments();
  const deNextRef = useRef(deNext);
  useEffect(() => {
    deNextRef.current = deNext;
    if (window.location.pathname !== ruta) return;
    sostener(deNext);
    if (siempre && window.location.pathname + window.location.search !== siempre)
      ponerDireccion(siempre, deNext);
  });
  const poner = useCallback(
    (url: string | URL, { nueva = false } = {}) => ponerDireccion(url, deNextRef.current, nueva),
    [],
  );
  const consulta = useMemo(() => new URLSearchParams(actual.split("?")[1] ?? ""), [actual]);
  return { poner, consulta };
}
