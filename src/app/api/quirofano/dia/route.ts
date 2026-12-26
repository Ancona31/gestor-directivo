import type { NextRequest } from "next/server";
import { ipDelCliente } from "@/lib/servidor/origen";
import { huellaDelDiaDelEnlace } from "@/lib/servidor/quirofano/programacion-publica";
import { esRobot, leerElDia, responder } from "./leer";

/**
 * Lo que pide la página pública del día (1334) mientras está abierta, sin sesión: la llave es el token, en el
 * cuerpo para que no quede en los registros en cada pregunta.
 *  - `programacion`: lo que ve quien abre el enlace, solo mientras abre;
 *  - `huella`: ¿sigue abriendo, y es lo que ya se enseña? Sin ningún dato; se pregunta cada pocos segundos.
 */
export async function POST(peticion: NextRequest) {
  const cuerpo = ((await peticion.json().catch(() => null)) ?? {}) as {
    token?: unknown;
    que?: unknown;
  };
  const token = typeof cuerpo.token === "string" ? cuerpo.token : "";
  if (cuerpo.que === "programacion") return leerElDia(peticion, token, false);
  if (esRobot(peticion)) return responder({ huella: null });
  try {
    return responder({
      huella: await huellaDelDiaDelEnlace(token, ipDelCliente(peticion.headers)),
    });
  } catch {
    return responder({ error: true }, 503);
  }
}
