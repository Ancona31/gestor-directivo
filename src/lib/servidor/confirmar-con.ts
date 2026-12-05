import { cookies } from "next/headers";
import { COOKIE_CONFIRMAR_CON } from "@/lib/acceso/rutas-acceso";

/**
 * Con qué confirmó la cuenta la última vez en este navegador: la pantalla abre directo en eso
 * (en la computadora, el PIN: cuatro teclas y listo). No es un secreto ni decide nada.
 */
export async function recordarConfirmarCon(metodo: "pin" | "passkey"): Promise<void> {
  (await cookies()).set(COOKIE_CONFIRMAR_CON, metodo, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 400 * 24 * 60 * 60,
  });
}

/** Lo recordado en este navegador (para la página de confirmación). */
export async function leerConfirmarCon(): Promise<"pin" | "passkey" | null> {
  const v = (await cookies()).get(COOKIE_CONFIRMAR_CON)?.value;
  return v === "pin" || v === "passkey" ? v : null;
}
