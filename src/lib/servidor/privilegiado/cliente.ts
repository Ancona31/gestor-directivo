import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/tipos/bd";
import { entornoPublicoSupabase } from "@/lib/datos/entorno";

/**
 * Cliente con la clave secreta de Supabase (AUDITORIA §5.2): salta toda la RLS. Solo lo usan
 * los módulos de esta carpeta, que llaman funciones app.* que validan por su cuenta.
 */
export function claveSecreta(): string {
  const clave = process.env.SUPABASE_SECRET_KEY;
  if (!clave) throw new Error("Falta SUPABASE_SECRET_KEY (ver .env.example).");
  return clave;
}

export function clientePrivilegiado() {
  const { url } = entornoPublicoSupabase();
  return createClient<Database>(url, claveSecreta(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
