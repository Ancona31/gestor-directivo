import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/tipos/bd";
import { entornoPublicoSupabase } from "./entorno";

/** Cabeceras de contexto que solo el servidor de la app arma (ver cabecerasDeDispositivo). */
const SOLO_SERVIDOR = ["x-dispositivo-navegador", "x-dispositivo-ip"];

/**
 * fetch que quita x-dispositivo-* de toda petición: el código del navegador no las fija, ni
 * por error. Es higiene, no defensa: quien llame a la API directo puede mandarlas igual, por
 * eso la bitácora las trata como declarativas.
 */
export const fetchSinCabecerasDeServidor: typeof fetch = (entrada, init) => {
  const cabeceras = new Headers(
    init?.headers ?? (entrada instanceof Request ? entrada.headers : undefined),
  );
  for (const nombre of SOLO_SERVIDOR) cabeceras.delete(nombre);
  return fetch(entrada, { ...init, headers: cabeceras });
};

/**
 * Cliente de Supabase para componentes de cliente. Usa la clave pública y la sesión de las
 * cookies que dejó el servidor; RLS decide qué ve. Es un singleton por pestaña.
 */
export function clienteNavegador() {
  const { url, clavePublica } = entornoPublicoSupabase();
  return createBrowserClient<Database>(url, clavePublica, {
    global: { fetch: fetchSinCabecerasDeServidor },
  });
}
