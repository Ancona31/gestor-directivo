import type { Salida, SesionJefe } from "@/lib/datos/jefatura/comun";
import type { PeticionDelPaciente, RespuestaAlPaciente } from "@/lib/dominio/atencion-paciente";
import type {
  AccionTele,
  EnlaceDeLaTele,
  EnlaceDelPaciente,
  LoDeLaTele,
} from "@/lib/dominio/atencion";
import {
  enlaceDeLaTele as conSuClave,
  enlaceDelPaciente as delPaciente,
  leerLaTele as leerConToken,
} from "@/lib/servidor/privilegiado/enlace-de-la-tele";

import { atenderAlPaciente as atender } from "@/lib/servidor/privilegiado/entrada-del-paciente";

/** Puerta de las pantallas a la tele y a la entrada del paciente (1432 y 1621); lo que usa la clave vive en privilegiado/. */

/** Lo que enseña quien abre `/tele/<token>` (sin sesión). */
export async function leerLaTele(
  token: string,
  ip: string | null,
  origen: string,
): Promise<LoDeLaTele> {
  return leerConToken(token, ip, origen);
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
): Promise<RespuestaAlPaciente> {
  return atender(p, ip);
}
