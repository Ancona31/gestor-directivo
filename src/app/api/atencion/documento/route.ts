import type { NextRequest } from "next/server";
import { ipDelCliente, origenPublico } from "@/lib/servidor/origen";
import { leerDocumento } from "@/lib/servidor/atencion";
import { esRobot, responder } from "../../quirofano/dia/leer";

/** Lo que dice la hoja de un paciente (1440), solo mientras su dirección abre. Sin caché. A un robot, nada. */
export async function POST(peticion: NextRequest) {
  const cuerpo = ((await peticion.json().catch(() => null)) ?? {}) as { token?: unknown };
  const token = typeof cuerpo.token === "string" ? cuerpo.token : "";
  if (esRobot(peticion)) return responder({ hoja: { estado: "no_disponible" } });
  try {
    return responder({
      hoja: await leerDocumento(
        token,
        ipDelCliente(peticion.headers),
        origenPublico(peticion.headers),
      ),
    });
  } catch {
    return responder({ error: true }, 503);
  }
}
