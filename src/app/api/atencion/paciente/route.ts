import type { NextRequest } from "next/server";
import { leerPeticion } from "@/lib/dominio/atencion-paciente";
import { atenderAlPaciente } from "@/lib/servidor/atencion";
import { ipDelCliente } from "@/lib/servidor/origen";
import { esRobot, responder } from "../../quirofano/dia/leer";

/**
 * La entrada del paciente (1439), sin cuenta ni cookies. La dirección, los datos y la sesión de la pestaña van en el cuerpo,
 * para que no queden en los registros. Sin caché. A un robot, nada.
 */
export async function POST(peticion: NextRequest) {
  const p = leerPeticion(await peticion.json().catch(() => null));
  if (!p || esRobot(peticion)) return responder({ sesion: null, lo: { estado: "no_disponible" } });
  try {
    return responder(await atenderAlPaciente(p, ipDelCliente(peticion.headers)));
  } catch {
    return responder({ error: true }, 503);
  }
}
