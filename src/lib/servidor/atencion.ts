import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Salida, SesionJefe } from "@/lib/datos/jefatura/comun";
import type { PeticionDelPaciente, RespuestaAlPaciente } from "@/lib/dominio/atencion-paciente";
import { leerAtencion, quejasDelMes } from "@/lib/datos/atencion";
import type {
  AccionTele,
  Atencion,
  EnlaceDeLaTele,
  EnlaceDelPaciente,
  LoDeLaTele,
  Quejas,
} from "@/lib/dominio/atencion";
import {
  direccionParaElPaciente as direccionConSuClave,
  enlaceDeLaTele as conSuClave,
  enlaceDelPaciente as delPaciente,
  imagenDeLaTele as imagenConToken,
  leerLaTele as leerConToken,
} from "@/lib/servidor/privilegiado/enlace-de-la-tele";
import {
  direccionDelDocumento,
  leerDocumento as documentoConToken,
  logoDelDocumento as logoConToken,
  type CualLogo,
} from "@/lib/servidor/privilegiado/documento-del-paciente";
import {
  atenderAlPaciente as atender,
  delAparato,
} from "@/lib/servidor/privilegiado/entrada-del-paciente";
import { esFaltaDePimienta } from "@/lib/servidor/privilegiado/pimienta";
import type { LaHoja } from "@/lib/dominio/atencion-incapacidad";

/** Puerta de las pantallas a la tele y a la entrada del paciente (1432 y 1439); lo que usa la clave vive en privilegiado/. */

/** Lo que enseña quien abre `/tele/<token>` (sin sesión). */
export async function leerLaTele(
  token: string,
  ip: string | null,
  origen: string,
): Promise<LoDeLaTele> {
  return leerConToken(token, ip, origen);
}

/** Los turnos, los casos y las quejas, con la dirección de cada solicitud. Sin la clave del servidor, va sin ellas. */
export async function atencionDelJefe(s: SesionJefe): Promise<Atencion> {
  return leerAtencion(s, direccionDeLaSolicitud);
}

/** Las quejas de otro mes, igual. */
export async function quejasDeOtroMes(s: SesionJefe, mes: string): Promise<Salida<Quejas>> {
  return quejasDelMes(s, mes, direccionDeLaSolicitud);
}

function direccionDeLaSolicitud(id: string, version: number): string | null {
  try {
    return direccionDelDocumento(id, version);
  } catch (e) {
    if (esFaltaDePimienta(e)) return null;
    throw e;
  }
}

export async function imagenDeLaTele(
  token: string,
  ip: string | null,
  imagen: string,
): Promise<ArrayBuffer | null> {
  return imagenConToken(token, ip, imagen);
}

/** La dirección para el jefe: la mira, la crea o la cambia. `visto`: la que tenía enfrente. */
export async function enlaceDeLaTele(
  s: SesionJefe,
  accion: AccionTele,
  visto: string | null,
  origen: string,
): Promise<Salida<EnlaceDeLaTele>> {
  return conSuClave(s, accion, visto, origen);
}

/**
 * La dirección de la entrada del paciente, para el QR de un papel del servicio (jefe y personal). Sin el sello del día: con
 * ella no se saca turno. Null: no se pone QR. Falla si la base no contestó.
 */
export async function direccionParaElPaciente(
  cliente: ClienteSupabase,
  origen: string,
): Promise<string | null> {
  return direccionConSuClave(cliente, origen);
}

/** Lo mismo, con la dirección que se le da al paciente. */
export async function enlaceDelPaciente(
  s: SesionJefe,
  accion: AccionTele,
  visto: string | null,
  origen: string,
): Promise<Salida<EnlaceDelPaciente>> {
  return delPaciente(s, accion, visto, origen);
}

/** Lo que hace quien abre `/atencion/<token>` (sin cuenta) y cómo queda. */
export async function atenderAlPaciente(
  p: PeticionDelPaciente,
  ip: string | null,
  aparato: string,
): Promise<RespuestaAlPaciente> {
  return atender(p, ip, aparato);
}
export { delAparato };

/** La hoja de un paciente, por su dirección (1440; sin cuenta). */
export async function leerDocumento(
  token: string,
  ip: string | null,
  origen: string,
): Promise<LaHoja> {
  return documentoConToken(token, ip, origen);
}

export async function logoDelDocumento(
  token: string,
  ip: string | null,
  cual: CualLogo,
): Promise<ArrayBuffer | null> {
  return logoConToken(token, ip, cual);
}

/** La misma hoja en PDF, tamaño carta, con los logos de Configuración; null, ya no abre. `jefe`: con su sesión. */
export async function documentoEnPDF(
  token: string,
  ip: string | null,
  origen: string,
  jefe?: SesionJefe,
): Promise<{ bytes: Buffer; nombre: string } | null> {
  const la = await documentoConToken(token, ip, origen, jefe);
  if (la.estado !== "abierta") return null;
  const logo = async (cual: CualLogo) => {
    const png = la.hoja.logos[cual]
      ? await logoConToken(token, ip, cual, jefe).catch(() => null)
      : null;
    return png ? `data:image/png;base64,${Buffer.from(png).toString("base64")}` : null;
  };
  const [principal, secundario] = await Promise.all([logo("principal"), logo("secundario")]);
  const [{ createElement }, { renderizarPDF }, { HojaDelPaciente }] = await Promise.all([
    import("react"),
    import("@/lib/pdf/renderizar"),
    import("@/lib/pdf/plantillas/hoja-del-paciente"),
  ]);
  const bytes = await renderizarPDF(
    createElement(HojaDelPaciente, { hoja: la.hoja, logos: { principal, secundario } }),
  );
  return { bytes, nombre: `${la.hoja.folio}.pdf` };
}
