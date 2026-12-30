import type { NextRequest } from "next/server";
import { esUuid } from "@/lib/archivos/ids";
import { leerEnvioAnterior, leerVigente } from "@/lib/datos/censo/vigente";
import { peticionInvalida, quienLee, responder } from "../respuestas";

/**
 * Cómo está un paciente en este momento: lo que un embudo compara justo antes de guardar.
 *   GET ?estancia=id[&valoracion=id][&protocolo=1][&clave=id]  → { ok, valor }; `valor` es null si ya no está en el censo
 * Con `clave` (la de una actualización diaria sin respuesta), también `envio`: si se guardó.
 */
export async function GET(peticion: NextRequest) {
  const consulta = peticion.nextUrl.searchParams;
  const estancia = consulta.get("estancia");
  const valoracion = consulta.get("valoracion");
  const clave = consulta.get("clave");
  if (clave !== null && !esUuid(clave)) return peticionInvalida();
  if (!esUuid(estancia) || (valoracion !== null && !esUuid(valoracion))) return peticionInvalida();
  const quien = await quienLee();
  if (quien instanceof Response) return quien;
  try {
    const [valor, envio] = await Promise.all([
      leerVigente(quien.cliente, estancia, valoracion, consulta.get("protocolo") === "1"),
      clave && leerEnvioAnterior(quien.cliente, estancia, clave),
    ]);
    return responder({ ok: true, valor, ...(clave && { envio }) }, 200, quien.cabeceras);
  } catch (e) {
    console.error(`[vigente] no se leyó: ${e instanceof Error ? e.message : e}`);
    return responder({ ok: false, error: "No se pudo leer cómo está ahora." }, 502);
  }
}
