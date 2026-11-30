"use client";

import { useSyncExternalStore } from "react";

/**
 * Última pantalla de trabajo (Inicio o un bloque) antes de entrar a Configuración, para el
 * renglón "Volver a …". Vive en sessionStorage: es comodidad de esta pestaña, nada más. Si no hay
 * (pestaña nueva, navegación privada), vuelve al piso.
 */
export interface Ubicacion {
  etiqueta: string;
  href: string;
}

const CLAVE = "gd-ubicacion-trabajo";
const PREDETERMINADA: Ubicacion = { etiqueta: "Piso", href: "/hoy" };
const oyentes = new Set<() => void>();
let ultimoTexto: string | null = null;
let ultimoValor: Ubicacion = PREDETERMINADA;

function leer(): Ubicacion {
  let texto: string | null = null;
  try {
    texto = window.sessionStorage.getItem(CLAVE);
  } catch {
    texto = null;
  }
  if (texto === ultimoTexto) return ultimoValor;
  ultimoTexto = texto;
  try {
    const v = texto ? (JSON.parse(texto) as Partial<Ubicacion>) : null;
    ultimoValor =
      v && typeof v.etiqueta === "string" && typeof v.href === "string" && v.href.startsWith("/")
        ? { etiqueta: v.etiqueta, href: v.href }
        : PREDETERMINADA;
  } catch {
    ultimoValor = PREDETERMINADA;
  }
  return ultimoValor;
}

export function recordarUbicacion(u: Ubicacion) {
  try {
    window.sessionStorage.setItem(CLAVE, JSON.stringify(u));
  } catch {
    // Sin almacenamiento: "Volver a" cae en el piso.
  }
  oyentes.forEach((o) => o());
}

function suscribir(o: () => void) {
  oyentes.add(o);
  return () => oyentes.delete(o);
}

export function useUbicacion(): Ubicacion {
  return useSyncExternalStore(suscribir, leer, () => PREDETERMINADA);
}
