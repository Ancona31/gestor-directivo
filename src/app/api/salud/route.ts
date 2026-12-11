import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { esFaltaComprobada, saludAcceso } from "@/lib/servidor/privilegiado/salud-acceso";

/**
 * Salud del despliegue (prueba de humo: scripts/humo.mjs). Además de "la app responde", dice si
 * la app puede hablar con Supabase: llama a app.salud() con la clave publicable (rol anon). Esa
 * función solo devuelve true (0091), así que un "fallo" señala un esquema app sin exponer en la
 * Data API, una clave o URL equivocada o un permiso roto, sin revelar datos ni el motivo.
 *
 * Y si alguien puede entrar (auditoría de arranque; privilegiado/salud-acceso.ts): `acceso` dice
 * "ok" o "fallo" y `acceso_faltan` qué falta, por nombre (pimienta_falta, anonimos_apagados,
 * sin_direccion, tarea_sin_programar…), nunca un secreto ni un dato de personas.
 *
 * Responde 503 solo ante faltas COMPROBADAS de Supabase o del acceso (nadie entraría: Supabase
 * respondió que no, con un 4xx, o falta la clave de los PIN); 200 si todo está bien, si Supabase no
 * está configurado (local sin base) o si algo no se pudo comprobar ahora (red, tiempo agotado de
 * 4 s, Supabase caído o lento: `supabase: "desconocido"` y `acceso_advertencias`, p. ej.
 * «anonimos_desconocido», «base_desconocida»). Tercera auditoría: en TODOS los chequeos.
 */
export async function GET() {
  await connection();
  const [supabase, acceso] = await Promise.all([saludSupabase(), saludAcceso()]);
  const falla = supabase === "fallo" || acceso.estado === "fallo";
  return NextResponse.json(
    {
      estado: falla ? "fallo" : "ok",
      entorno: process.env.VERCEL_ENV ?? "local",
      version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev",
      hora: new Date().toISOString(),
      supabase,
      acceso: acceso.estado,
      acceso_faltan: acceso.faltan,
      acceso_advertencias: acceso.advertencias,
    },
    { status: falla ? 503 : 200, headers: { "Cache-Control": "no-store" } },
  );
}

async function saludSupabase(): Promise<"ok" | "fallo" | "desconocido" | "sin_configurar"> {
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
    const { data, error, status } = await cliente.schema("app").rpc("salud");
    if (!error) return data === true ? "ok" : "fallo";
    return esFaltaComprobada(status) ? "fallo" : "desconocido";
  } catch {
    return "desconocido";
  }
}
