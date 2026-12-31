import { connection, type NextRequest } from "next/server";
import { TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { vaPorPost } from "@/lib/navegacion/ruta-de-lectura";
import { esLecturaAparte, LECTURAS_APARTE } from "@/lib/servidor/lecturas-aparte";
import { peticionInvalida, responder } from "../../censo/respuestas";

/**
 * Lo que las pantallas leen solas (`leerAparte`): la lista y cada lectura están en
 * `src/lib/servidor/lecturas-aparte.ts`. Contesta `{ valor }`, también cuando no hay sesión: cada una
 * lo dice a su modo, como cuando eran acciones. No pasa por el proxy: leer no marca actividad.
 */
type Contexto = { params: Promise<{ cual: string }> };

async function contestar(peticion: NextRequest, { params }: Contexto, porPost: boolean) {
  await connection();
  const { cual } = await params;
  if (!esLecturaAparte(cual) || vaPorPost(cual) !== porPost)
    return responder({ ok: false, error: "No existe." }, 404);
  const d = peticion.nextUrl.searchParams.get("d");
  let datos: unknown;
  try {
    datos = d === null ? undefined : JSON.parse(d);
  } catch {
    return peticionInvalida();
  }
  try {
    const leer = LECTURAS_APARTE[cual] as (c: ClienteSupabase, d: unknown) => Promise<unknown>;
    return responder({ valor: (await leer(await clienteServidor(), datos)) ?? null });
  } catch (e) {
    console.error(`[lecturas] ${cual}: ${e instanceof Error ? e.message : e}`);
    return responder({ ok: false, error: TEXTO_SIN_COMPROBAR }, 503);
  }
}

export const GET = (peticion: NextRequest, contexto: Contexto) =>
  contestar(peticion, contexto, false);
export const POST = (peticion: NextRequest, contexto: Contexto) =>
  contestar(peticion, contexto, true);
