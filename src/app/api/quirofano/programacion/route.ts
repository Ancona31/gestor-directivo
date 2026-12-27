import type { NextRequest } from "next/server";
import { ipDelCliente } from "@/lib/servidor/origen";
import {
  huellaDelEnlace,
  programacionDelEnlace,
} from "@/lib/servidor/quirofano/programacion-publica";
import { esRobot, responder } from "../dia/leer";

/**
 * Lo que pide la página pública de la colegiada (1489) mientras está abierta, sin sesión: la llave es el token,
 * en el cuerpo para que no quede en los registros en cada pregunta. Solo lectura. A un robot, nada.
 *  - `programacion`: las semanas autorizadas que no han terminado, solo mientras el enlace abre;
 *  - `huella`: ¿sigue abriendo, y es lo que ya se enseña? Sin ningún dato; se pregunta cada pocos segundos.
 */
export async function POST(peticion: NextRequest) {
  const cuerpo = ((await peticion.json().catch(() => null)) ?? {}) as {
    token?: unknown;
    que?: unknown;
  };
  const token = typeof cuerpo.token === "string" ? cuerpo.token : "";
  const datos = cuerpo.que === "programacion";
  if (esRobot(peticion))
    return responder(datos ? { programacion: { estado: "no_disponible" } } : { huella: null });
  const ip = ipDelCliente(peticion.headers);
  try {
    return responder(
      datos
        ? { programacion: await programacionDelEnlace(token, ip) }
        : { huella: await huellaDelEnlace(token, ip) },
    );
  } catch {
    return responder({ error: true }, 503);
  }
}
