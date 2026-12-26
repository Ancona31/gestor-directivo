import { NextResponse } from "next/server";
import { CABECERAS_SIN_RASTRO, RUTA_ENTRADA } from "@/lib/acceso/canje";
import { leer, SIN_LEER } from "@/lib/acceso/sin-comprobar";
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
 * Si no se pudo leer (no: si el código no existe), lo dice la pantalla (`?motivo=sin_leer`).
 */
export async function recibirDireccionDelHospital(codigo: string): Promise<NextResponse> {
  const irA = (ruta: string) =>
    new NextResponse(null, { status: 303, headers: { Location: ruta, ...CABECERAS_SIN_RASTRO } });
  const hospital = codigoDeHospital(codigo);
  // Freno por IP antes de preguntarle a la base (nadie prueba códigos de hospital a ciegas).
  if (!hospital) return irA(RUTA_ENTRADA);
  const nombre = await leer(
    frenoDeLaDireccion().then((dentro) => (dentro ? nombreDelHospital(hospital) : null)),
  );
  // Si es la que este equipo ya recuerda, /entrada la vuelve a leer y lo dice si sigue fallando.
  if (nombre === SIN_LEER && (await hospitalRecordado()) !== hospital)
    return irA(`${RUTA_ENTRADA}?motivo=${SIN_LEER}`);
  const respuesta = irA(RUTA_ENTRADA);
  if (!nombre || nombre === SIN_LEER) return respuesta;
  // El equipo: su cookie se crea aquí si aún no la tiene (la base solo ve su SHA-256).
  await huellaEquipo(true);
  for (const c of cookiesDelHospital(hospital))
    respuesta.cookies.set(c.nombre, c.valor, c.opciones);
  return respuesta;
}

/**
 * Para la pantalla de /entrada: el hospital de este equipo (código y nombre). null si no recuerda
 * ninguno vigente; `SIN_LEER` si no se pudo leer.
 */
export async function hospitalDeEsteEquipo(): Promise<
  { codigo: string; nombre: string } | null | typeof SIN_LEER
> {
  const codigo = await hospitalRecordado();
  if (!codigo) return null;
  const nombre = await leer(nombreDelHospital(codigo));
  if (nombre === SIN_LEER) return SIN_LEER;
  if (!nombre) return null;
  return { codigo, nombre };
}
