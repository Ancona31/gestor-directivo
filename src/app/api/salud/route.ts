import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { connection } from "next/server";

/**
 * Salud del despliegue (prueba de humo: scripts/humo.mjs). Además de "la app responde", dice si
 * la app puede hablar con Supabase: llama a app.salud() con la clave publicable (rol anon). Esa
 * función solo devuelve true (0091), así que un "fallo" señala un esquema app sin exponer en la
 * Data API, una clave o URL equivocada o un permiso roto, sin revelar datos ni el motivo.
 * Siempre responde 200: el proceso está vivo aunque Supabase no.
 */
export async function GET() {
  await connection();
  return NextResponse.json(
    {
      estado: "ok",
      entorno: process.env.VERCEL_ENV ?? "local",
      version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev",
      hora: new Date().toISOString(),
      supabase: await saludSupabase(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

async function saludSupabase(): Promise<"ok" | "fallo" | "sin_configurar"> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !clave) return "sin_configurar";
  try {
    const cliente = createClient(url, clave, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: (entrada, init) => fetch(entrada, { ...init, signal: AbortSignal.timeout(4000) }),
      },
    });
    const { data, error } = await cliente.schema("app").rpc("salud");
    return !error && data === true ? "ok" : "fallo";
  } catch {
    return "fallo";
  }
}
