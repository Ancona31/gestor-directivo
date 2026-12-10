import { NextResponse } from "next/server";
import { CABECERAS_SIN_RASTRO, RUTA_ENTRADA } from "@/lib/acceso/canje";
import { huellaEquipo } from "@/lib/servidor/equipo";
import {
  codigoDeHospital,
  cookiesDelHospital,
  frenoDeLaDireccion,
  hospitalRecordado,
  nombreDelHospital,
  tomarCodigoDelQr,
} from "@/lib/servidor/privilegiado/entrada";

/**
 * Dirección fija del hospital (/h/<código>, la del QR pegado en el servicio). El código se
 * comprueba en la base (app.hospital_de_codigo, que deriva la unidad con app.unidad_de_codigo):
 * solo uno vigente queda recordado en este equipo (cookie httpOnly gd_hospital, solo el código).
 * Si el QR es el de una hoja de códigos (?c=XXXX-XXXX), el código de la persona viaja a /entrada
 * en una cookie httpOnly de 10 min, nunca en la dirección. La respuesta no deja rastro (Referer,
 * caché) del código de la hoja.
 */
export async function recibirDireccionDelHospital(
  codigo: string,
  codigoHoja: string | null,
): Promise<NextResponse> {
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
  for (const c of cookiesDelHospital(hospital, codigoHoja))
    respuesta.cookies.set(c.nombre, c.valor, c.opciones);
  return respuesta;
}

/** Para la pantalla de /entrada: el hospital de este equipo (código y nombre) y el código del QR. */
export async function hospitalDeEsteEquipo(): Promise<{
  codigo: string;
  nombre: string;
  codigoQr: string | null;
} | null> {
  const codigo = await hospitalRecordado();
  if (!codigo) return null;
  const nombre = await nombreDelHospital(codigo).catch(() => null);
  if (!nombre) return null;
  return { codigo, nombre, codigoQr: await tomarCodigoDelQr() };
}
