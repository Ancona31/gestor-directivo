/**
 * Variables públicas de Supabase (van al navegador). Se leen al usarse, no al importar,
 * para que `next build` no exija un proyecto de Supabase. Se escriben literales para que
 * Next las incruste en el código del navegador.
 */
export function entornoPublicoSupabase(): { url: string; clavePublica: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clavePublica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !clavePublica) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (ver .env.example).",
    );
  }
  return { url, clavePublica };
}
