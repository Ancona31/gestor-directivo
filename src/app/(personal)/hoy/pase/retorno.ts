/**
 * Dónde va el pase de este aparato, para la pastilla flotante «Pase de visita · cama 305 ·
 * Volver» (propuesta §2.7): la dirección del paciente actual y su cama. Vive en sessionStorage de
 * la pestaña (solo la cama y el id de la estancia en la dirección; ningún nombre ni dato clínico)
 * y caduca a las 3 horas. «✕ Salir» del pase la borra. Si el navegador no deja guardar, no hay
 * pastilla: «Pase de visita» sigue en el menú.
 */
import { useSyncExternalStore } from "react";

const CLAVE = "argus.pase.retorno";
const VIGENCIA_MS = 3 * 60 * 60 * 1000;

export interface Retorno {
  href: string;
  cama: string;
  en: number;
}

const oyentes = new Set<() => void>();
let cache: { crudo: string | null; valor: Retorno | null } = { crudo: null, valor: null };

function leer(): Retorno | null {
  let crudo: string | null = null;
  try {
    crudo = window.sessionStorage.getItem(CLAVE);
  } catch {
    return null;
  }
  if (crudo === cache.crudo) return cache.valor;
  let valor: Retorno | null = null;
  try {
    const r = crudo ? (JSON.parse(crudo) as Partial<Retorno>) : null;
    if (
      r &&
      typeof r.href === "string" &&
      r.href.startsWith("/hoy/pase") &&
      typeof r.cama === "string" &&
      typeof r.en === "number" &&
      Date.now() - r.en < VIGENCIA_MS
    )
      valor = { href: r.href, cama: r.cama, en: r.en };
  } catch {
    valor = null;
  }
  cache = { crudo, valor };
  return valor;
}

export function guardarRetorno(r: Omit<Retorno, "en">) {
  try {
    window.sessionStorage.setItem(CLAVE, JSON.stringify({ ...r, en: Date.now() }));
  } catch {
    return;
  }
  oyentes.forEach((f) => f());
}

export function olvidarRetorno() {
  try {
    window.sessionStorage.removeItem(CLAVE);
  } catch {
    return;
  }
  oyentes.forEach((f) => f());
}

export function useRetorno(): Retorno | null {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    leer,
    () => null,
  );
}
