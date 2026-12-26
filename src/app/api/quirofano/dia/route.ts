import { NextResponse, type NextRequest } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { esRobotDeVistaPrevia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { ipDelCliente } from "@/lib/servidor/origen";
import {
  huellaDelDiaDelEnlace,
  programacionDelDiaDelEnlace,
} from "@/lib/servidor/quirofano/programacion-publica";

/**
 * Lo que pide la página pública del día (1319), sin sesión: la llave es el token, que va en el cuerpo para
 * que no quede en los registros.
 *  - `programacion`: lo que ve quien abre el enlace, solo mientras abre;
 *  - `huella`: ¿sigue abriendo, y es lo que ya se enseña? Sin ningún dato; se pregunta cada pocos segundos.
 */
export async function POST(peticion: NextRequest) {
  const cuerpo = ((await peticion.json().catch(() => null)) ?? {}) as {
    token?: unknown;
    que?: unknown;
  };
  const token = typeof cuerpo.token === "string" ? cuerpo.token : "";
  const robot = esRobotDeVistaPrevia(peticion.headers.get("user-agent"));
  try {
    const respuesta =
      cuerpo.que === "programacion"
        ? {
            programacion: robot
              ? { estado: "no_disponible" }
              : await programacionDelDiaDelEnlace(token, ipDelCliente(peticion.headers)),
          }
        : { huella: robot ? null : await huellaDelDiaDelEnlace(token) };
    return NextResponse.json(respuesta, { headers: CABECERAS_SIN_RASTRO });
  } catch {
    return NextResponse.json({ error: true }, { status: 503, headers: CABECERAS_SIN_RASTRO });
  }
}
