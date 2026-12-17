import { NextResponse } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { RUTA_REGISTRO } from "@/lib/acceso/registro";
import {
  pantallaRegistro,
  recibirEnlace,
  type PantallaRegistro,
} from "@/lib/servidor/privilegiado/registro";

/**
 * Enlace de invitación del servicio (/r/<código>, 1003): deja el enlace recordado en este teléfono
 * (cookie httpOnly gd_registro) y, si está vigente, la dirección del hospital (como /h/), y lleva
 * a /registro. El código no se queda en la barra ni en el Referer. Un código que no es de ningún
 * servicio lleva a /registro sin recordar nada. Lo comprueba privilegiado/registro.ts.
 */
export async function recibirEnlaceDeRegistro(codigo: string): Promise<NextResponse> {
  const respuesta = new NextResponse(null, {
    status: 303,
    headers: { Location: RUTA_REGISTRO, ...CABECERAS_SIN_RASTRO },
  });
  for (const c of await recibirEnlace(codigo).catch(() => []))
    respuesta.cookies.set(c.nombre, c.valor, c.opciones);
  return respuesta;
}

/** Para /registro: el enlace de este teléfono y su última solicitud (solo lee). */
export async function pantallaDeRegistro(): Promise<PantallaRegistro> {
  return pantallaRegistro().catch(() => ({ invitacion: null, solicitud: null, servicios: [] }));
}
