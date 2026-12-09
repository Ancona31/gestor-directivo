import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";

/**
 * El equipo: una cookie httpOnly propia de este navegador (32 bytes al azar) que la base solo ve
 * como SHA-256. Sirve para contar los fallos del PIN «en este equipo»; no es un secreto ni una
 * prueba (si alguien la borra, cae en el tope de toda la cuenta). No usa la clave de servicio: la
 * usan el PIN de la cuenta (privilegiado/pin-cuenta.ts) y la depuración del historial de censos
 * (m1, 0691), que comprueba el PIN con la sesión del jefe.
 */
export const COOKIE_EQUIPO = "gd_equipo";
const COOKIE_EQUIPO_SEGUNDOS = 400 * 24 * 60 * 60;

/** SHA-256 de la cookie del equipo en el formato bytea de PostgREST; la crea si se pide. */
export async function huellaEquipo(crear: boolean): Promise<string | null> {
  const almacen = await cookies();
  let valor = almacen.get(COOKIE_EQUIPO)?.value ?? null;
  if (!valor || !/^[A-Za-z0-9_-]{43}$/.test(valor)) {
    if (!crear) return null;
    valor = randomBytes(32).toString("base64url");
    almacen.set(COOKIE_EQUIPO, valor, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: COOKIE_EQUIPO_SEGUNDOS,
    });
  }
  return `\\x${createHash("sha256").update(valor).digest("hex")}`;
}
