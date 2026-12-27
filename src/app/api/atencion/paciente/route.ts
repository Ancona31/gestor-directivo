import type { NextRequest } from "next/server";
import { leerPeticion } from "@/lib/dominio/atencion-paciente";
import { atenderAlPaciente, delAparato } from "@/lib/servidor/atencion";
import { ipDelCliente } from "@/lib/servidor/origen";
import { esRobot, responder } from "../../quirofano/dia/leer";

/**
 * La entrada del paciente (1439), sin cuenta. La dirección, los datos y la sesión de la pestaña van en el cuerpo, para que no
 * queden en los registros. Sin caché. A un robot, nada. La cookie dice solo qué aparato es, y la página no la
 * lee.
 */
const COOKIE = "argus_atencion";
const DIAS = 400;

export async function POST(peticion: NextRequest) {
  const p = leerPeticion(await peticion.json().catch(() => null));
  if (!p || esRobot(peticion)) return responder({ sesion: null, lo: { estado: "no_disponible" } });
  try {
    const aparato = delAparato(peticion.cookies.get(COOKIE)?.value);
    const respuesta = responder(
      await atenderAlPaciente(p, ipDelCliente(peticion.headers), aparato),
    );
    if (p.que === "abrir" || p.que === "entrar")
      respuesta.cookies.set(COOKIE, aparato, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/api/atencion/paciente",
        maxAge: DIAS * 24 * 60 * 60,
      });
    return respuesta;
  } catch {
    return responder({ error: true }, 503);
  }
}
