import type { Salida, SesionJefe } from "@/lib/datos/jefatura/comun";
import type { AccionTele, EnlaceDeLaTele, LoDeLaTele } from "@/lib/dominio/atencion";
import {
  enlaceDeLaTele as conSuClave,
  leerLaTele as leerConToken,
} from "@/lib/servidor/privilegiado/enlace-de-la-tele";

/** Puerta de las pantallas a la dirección de la tele (1432); lo privilegiado vive en privilegiado/enlace-de-la-tele.ts. */

/** Lo que enseña quien abre `/tele/<token>` (sin sesión). */
export async function leerLaTele(token: string, ip: string | null): Promise<LoDeLaTele> {
  return leerConToken(token, ip);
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
