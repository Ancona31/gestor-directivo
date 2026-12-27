import type { NextRequest } from "next/server";
import { ipDelCliente, origenPublico } from "@/lib/servidor/origen";
import { leerLaTele } from "@/lib/servidor/atencion";
import { esRobot, responder } from "../../quirofano/dia/leer";

/**
 * Lo que enseña la tele de turnos (1620), solo mientras su dirección abre. El token va en el cuerpo, no en la dirección, para
 * que no quede en los registros. Sin caché. A un robot, nada.
 */
export async function POST(peticion: NextRequest) {
  const cuerpo = ((await peticion.json().catch(() => null)) ?? {}) as { token?: unknown };
  const token = typeof cuerpo.token === "string" ? cuerpo.token : "";
  if (esRobot(peticion)) return responder({ tele: { estado: "no_disponible" } });
  try {
    return responder({
      tele: await leerLaTele(
        token,
        ipDelCliente(peticion.headers),
        origenPublico(peticion.headers),
      ),
    });
  } catch {
    return responder({ error: true }, 503);
  }
}
