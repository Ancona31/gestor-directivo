import { NextResponse } from "next/server";
import { CABECERAS_SIN_RASTRO, RUTA_ENTRADA } from "@/lib/acceso/canje";
import { huellaEquipo } from "@/lib/servidor/equipo";
import {
  codigoDeHospital,
  cookiesDelHospital,
  frenoDeLaDireccion,
  hospitalRecordado,
  nombreDelHospital,
} from "@/lib/servidor/privilegiado/entrada";

/**
 * Dirección fija del hospital (/h/<código>, la del QR pegado en el servicio). El código se
 * comprueba en la base (app.hospital_de_codigo, que deriva la unidad con app.unidad_de_codigo):
 * solo uno vigente queda recordado en este equipo (cookie httpOnly gd_hospital, solo el código).
 * El QR de una hoja de códigos (0816) lleva a la persona y su código en el fragmento
 * (`/h/<código>#p=…&c=…`): el navegador no lo manda al servidor ni lo pone en el Referer, y lo
 * conserva al seguir la redirección a /entrada, que lo lee, lo manda por acción de servidor y lo
 * borra de la barra. La consulta (?…) ya no se lee. La respuesta no deja rastro (Referer, caché).
 */
export async function recibirDireccionDelHospital(codigo: string): Promise<NextResponse> {
  const respuesta = new NextResponse(null, {
    status: 303,
    headers: { Location: RUTA_ENTRADA, ...CABECERAS_SIN_RASTRO },
  });
  const hospital = codigoDeHospital(codigo);
  // Freno por IP antes de preguntarle a la base (nadie prueba códigos de hospital a ciegas).
  if (!hospital || !(await frenoDeLaDireccion().catch(() => false))) return respuesta;
  if (!(await nombreDelHospital(hospital).catch(() => null))) return respuesta;
  // El equipo: su cookie se crea aquí si aún no la tiene (la base solo ve su SHA-256).
  await huellaEquipo(true);
  for (const c of cookiesDelHospital(hospital))
    respuesta.cookies.set(c.nombre, c.valor, c.opciones);
  return respuesta;
}

/** Para la pantalla de /entrada: el hospital de este equipo (código y nombre). */
export async function hospitalDeEsteEquipo(): Promise<{ codigo: string; nombre: string } | null> {
  const codigo = await hospitalRecordado();
  if (!codigo) return null;
  const nombre = await nombreDelHospital(codigo).catch(() => null);
  if (!nombre) return null;
  return { codigo, nombre };
}
