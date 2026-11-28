import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { Database } from "@/tipos/bd";
import { entornoPublicoSupabase } from "./entorno";

export interface CookieAEscribir {
  name: string;
  value: string;
  options: CookieOptions;
}

export interface AlmacenCookies {
  leer: () => { name: string; value: string }[];
  /** Recibe las cookies de sesión y las cabeceras anti-caché que deben acompañarlas. */
  escribir: (cookies: CookieAEscribir[], cabeceras: Record<string, string>) => void;
}

/**
 * Cliente de Supabase (clave pública + sesión del usuario) sobre un almacén de cookies
 * cualquiera: el de `next/headers`, el de una petición del proxy o una respuesta de un
 * route handler. Crear uno nuevo por petición; nunca compartirlo.
 */
export function clienteConCookies(almacen: AlmacenCookies) {
  const { url, clavePublica } = entornoPublicoSupabase();
  return createServerClient<Database>(url, clavePublica, {
    cookies: {
      getAll: almacen.leer,
      setAll: almacen.escribir,
    },
  });
}

export type ClienteSupabase = ReturnType<typeof clienteConCookies>;
