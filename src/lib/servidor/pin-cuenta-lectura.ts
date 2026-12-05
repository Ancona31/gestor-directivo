import {
  estadoPinCuenta,
  intentosPinCuenta,
  type EstadoPinCuenta,
} from "@/lib/servidor/privilegiado/pin-cuenta";
import type { IntentoPin } from "@/lib/acceso/pin-jefe";

/**
 * Lecturas del PIN de la cuenta del jefe para las páginas del servidor (0594). Igual que las
 * acciones, comprueban la sesión del navegador antes de usar la clave de servicio; si la base
 * no contesta, la pantalla sigue con la passkey.
 */
export async function leerPinCuenta(): Promise<EstadoPinCuenta | null> {
  return estadoPinCuenta().catch(() => null);
}

/** null: la sesión no está verificada con passkey (o no es una cuenta con contraseña). */
export async function leerIntentosPin(): Promise<IntentoPin[] | null> {
  return intentosPinCuenta().catch(() => null);
}

export type { EstadoPinCuenta };
