import {
  estadoPinCuenta,
  intentosPinCuenta,
  lecturaPinCuenta,
  type EstadoPinCuenta,
} from "@/lib/servidor/privilegiado/pin-cuenta";
import type { IntentoPin, MotivoSinPin } from "@/lib/acceso/pin-jefe";

/**
 * Lecturas del PIN de la cuenta del jefe para las páginas del servidor (0597). Igual que las
 * acciones, comprueban la sesión del navegador antes de usar la clave de servicio; si la base
 * no contesta, la pantalla sigue con la passkey.
 */
export async function leerPinCuenta(): Promise<EstadoPinCuenta | null> {
  return estadoPinCuenta().catch(() => null);
}

/**
 * Para el renglón «PIN de la computadora» y su pantalla (0603): el estado o, si en esta sesión
 * no se puede usar, por qué (nunca un renglón escondido ni una pantalla muda).
 */
export async function leerPinCuentaConMotivo(): Promise<
  { estado: EstadoPinCuenta } | { motivo: MotivoSinPin }
> {
  return lecturaPinCuenta().catch(() => ({ motivo: "fallo" as const }));
}

/** null: la sesión no está verificada con passkey (o no es una cuenta con contraseña). */
export async function leerIntentosPin(): Promise<IntentoPin[] | null> {
  return intentosPinCuenta().catch(() => null);
}

export type { EstadoPinCuenta };
