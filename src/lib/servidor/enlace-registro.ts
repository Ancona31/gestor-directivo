import { NextResponse } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { codigoDeInvitacion, RUTA_REGISTRO } from "@/lib/acceso/registro";
import { leer, SIN_LEER } from "@/lib/acceso/sin-comprobar";
import {
  codigoRecordado,
  pantallaRegistro,
  recibirEnlace,
  type PantallaRegistro,
} from "@/lib/servidor/privilegiado/registro";

/**
 * Enlace de invitación del servicio (/r/<código>, 1003): deja el enlace recordado en este teléfono
 * (cookie httpOnly gd_registro) y, si está vigente, la dirección del hospital (como /h/), y lleva
 * a /registro. El código no se queda en la barra ni en el Referer. Un código que no es de ningún
 * servicio lleva a /registro sin recordar nada; si no se pudo leer, la pantalla lo dice
 * (`?motivo=sin_leer`). Lo comprueba privilegiado/registro.ts.
 */
export async function recibirEnlaceDeRegistro(codigo: string): Promise<NextResponse> {
  const cookies = await leer(recibirEnlace(codigo));
  // Si es el que este teléfono ya recuerda, /registro lo vuelve a leer y lo dice si sigue fallando.
  const falla = cookies === SIN_LEER && (await codigoRecordado()) !== codigoDeInvitacion(codigo);
  const respuesta = new NextResponse(null, {
    status: 303,
    headers: {
      Location: falla ? `${RUTA_REGISTRO}?motivo=${SIN_LEER}` : RUTA_REGISTRO,
      ...CABECERAS_SIN_RASTRO,
    },
  });
  for (const c of cookies === SIN_LEER ? [] : cookies)
    respuesta.cookies.set(c.nombre, c.valor, c.opciones);
  return respuesta;
}

/** Para /registro: el enlace de este teléfono y su última solicitud (solo lee), o `SIN_LEER`. */
export async function pantallaDeRegistro(): Promise<PantallaRegistro | typeof SIN_LEER> {
  return leer(pantallaRegistro());
}
