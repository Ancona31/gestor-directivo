import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/tipos/bd";
import { entornoPublicoSupabase } from "./entorno";

/**
 * Cliente de Supabase para componentes de cliente. Usa la clave pública y la sesión de las
 * cookies que dejó el servidor; RLS decide qué ve. Es un singleton por pestaña.
 */
export function clienteNavegador() {
  const { url, clavePublica } = entornoPublicoSupabase();
  return createBrowserClient<Database>(url, clavePublica);
}
