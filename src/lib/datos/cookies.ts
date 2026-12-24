import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { Database } from "@/tipos/bd";
import { cabecerasDeDispositivo } from "@/lib/acceso/canje";
import { entornoPublicoSupabase } from "./entorno";
import { fetchVigilado } from "./lecturas-fallidas";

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
 *
 * `peticion` son las cabeceras de la petición ORIGINAL del dispositivo: de ellas se arman
 * x-dispositivo-navegador / x-dispositivo-ip, que la bitácora usa (ver cabecerasDeDispositivo).
 */
export function clienteConCookies(almacen: AlmacenCookies, peticion?: Pick<Headers, "get">) {
  const { url, clavePublica } = entornoPublicoSupabase();
  const red = fetchVigilado();
  const cliente = createServerClient<Database>(url, clavePublica, {
    cookies: {
      getAll: almacen.leer,
      setAll: almacen.escribir,
    },
    global: {
      fetch: red.fetch,
      ...(peticion ? { headers: cabecerasDeDispositivo(peticion) } : {}),
    },
  });
  red.vigilar(cliente);
  return cliente;
}

export type ClienteSupabase = ReturnType<typeof clienteConCookies>;
