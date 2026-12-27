"use client";

import { useMemo, useSyncExternalStore } from "react";
import { BLOQUES, type ClaveBloque } from "@/lib/navegacion/bloques";
import { alternarModulo, llaveModulos, modulosCerrados } from "@/lib/navegacion/modulos-cerrados";
import { casilla } from "@/lib/navegacion/pestana";

const MODULOS = BLOQUES.map((b) => b.clave);

/** Lo vigente en este documento, por persona. Con el almacenamiento bloqueado, vale mientras dure. */
const vigente = new Map<string, string>();
const oyentes = new Set<() => void>();

function leer(persona: string): string {
  let v = vigente.get(persona);
  if (v === undefined) {
    v = casilla(llaveModulos(persona)).leer() ?? "";
    vigente.set(persona, v);
  }
  return v;
}

function suscribir(persona: string, avisar: () => void) {
  // Otra pestaña de este aparato, con la misma persona, cambió su barra: se sigue aquí.
  const alAlmacen = (e: StorageEvent) => {
    if (e.key !== llaveModulos(persona)) return;
    vigente.set(persona, e.newValue ?? "");
    avisar();
  };
  oyentes.add(avisar);
  window.addEventListener("storage", alAlmacen);
  return () => {
    oyentes.delete(avisar);
    window.removeEventListener("storage", alAlmacen);
  };
}

/** Los módulos que esta persona dejó cerrados, y cómo abrir o cerrar uno. */
export function useModulosCerrados(persona: string) {
  const guardado = useSyncExternalStore(
    useMemo(() => (avisar: () => void) => suscribir(persona, avisar), [persona]),
    () => leer(persona),
    // El servidor no lo sabe: todo abierto, y el guion lo cierra antes de pintar.
    () => "",
  );
  return {
    cerrados: useMemo(() => modulosCerrados(guardado, MODULOS), [guardado]),
    alternar: (modulo: ClaveBloque) => {
      const nuevo = alternarModulo(leer(persona), modulo, MODULOS);
      vigente.set(persona, nuevo);
      casilla(llaveModulos(persona)).poner(nuevo);
      oyentes.forEach((o) => o());
    },
  };
}
