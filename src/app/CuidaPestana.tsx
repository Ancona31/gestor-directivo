"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { rutaDeAcceso } from "@/lib/acceso/rutas-acceso";
import {
  enPantalla,
  terminoLaSesion,
  vaciarPestana,
  vigilarPestana,
} from "@/lib/navegacion/pestana";
import { sinMotivo } from "@/lib/acceso/sin-sesion";
import { taparPantalla } from "./(personal)/_acceso/CubiertaSesion";

/**
 * En el marco de las pantallas con sesión: la pestaña es de quien está (lib/navegacion/pestana.ts).
 * En las de acceso todavía no se enseña lo de nadie.
 */
export function CuidaPestana() {
  const ruta = usePathname();
  useLayoutEffect(() => vigilarPestana(taparPantalla), []);
  useLayoutEffect(() => {
    if (ruta === "/elige-nombre") vaciarPestana();
    else if (!rutaDeAcceso(ruta)) enPantalla();
  }, [ruta]);
  return null;
}

/** En las entradas públicas: si se llegó porque la sesión terminó, la pestaña se vacía. */
export function PestanaSinSesion() {
  const ruta = usePathname();
  useEffect(() => {
    const aqui = sinMotivo(window.location.href);
    if (!aqui) return;
    window.history.replaceState(window.history.state, "", aqui);
    terminoLaSesion(aqui);
  }, [ruta]);
  return null;
}
