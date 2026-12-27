import { createHmac } from "node:crypto";
import type { Database } from "@/tipos/bd";
import { claveSecreta, clientePrivilegiado } from "./cliente";

/**
 * Acceso sin login con la clave secreta de Supabase (AUDITORIA §5.2; el cliente está en
 * ./cliente). Salta toda la RLS: aquí solo se llaman las funciones app.* del acceso, que
 * validan por su cuenta.
 * La regla de ESLint de `privilegiado/` impide importarlo fuera de las rutas permitidas.
 */

export type SesionCanjeada = Database["public"]["Tables"]["sesiones_dispositivo"]["Row"];

/**
 * Clave del freno de intentos: HMAC de la IP con la clave secreta, para no guardar la IP en
 * claro ni un hash que se invierta probando las 2^32 direcciones IPv4.
 */
export function claveDeIntento(operacion: string, ip: string | null): string {
  const huella = createHmac("sha256", claveSecreta())
    .update(`${operacion}:${ip ?? "sin-ip"}`)
    .digest("base64url");
  return `${operacion}:${huella}`;
}

/** Cuenta un intento; true si sigue dentro del máximo de la ventana. */
export async function registrarIntento(
  clave: string,
  maximo: number,
  ventanaSegundos: number,
): Promise<boolean> {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("registrar_intento", { clave, maximo, ventana: `${ventanaSegundos} seconds` });
  if (error) throw new Error(`registrar_intento falló: ${error.message}`);
  return data === true;
}

/**
 * Canjea el token por una sesión de dispositivo del usuario anónimo `usuarioId`.
 * Devuelve null si el token no sirve (inexistente, revocado o servicio inactivo: la base
 * responde lo mismo para los tres).
 */
export async function canjearEnlace(entrada: {
  token: string;
  usuarioId: string;
  navegador: string | null;
  ip: string | null;
  /** Sesión anterior de ESTE dispositivo: si era del mismo enlace, no gasta un lugar (0080). */
  reemplaza?: string | null;
}): Promise<SesionCanjeada | null> {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("canjear_enlace", {
      token: entrada.token,
      usuario: entrada.usuarioId,
      navegador: entrada.navegador ?? "",
      ip: entrada.ip,
      reemplaza: (entrada.reemplaza ?? null) as string,
    });
  if (error?.code === "28000") return null;
  if (error || !data) throw new Error(`canjear_enlace falló: ${error?.message ?? "sin sesión"}`);
  return data;
}

/**
 * Transición (0808): si el token es de un enlace personal cuyo servicio ya apagó sus enlaces, el día
 * en que se apagaron y el código del hospital (para mandar a su dirección). null en cualquier otro
 * caso (token inventado, enlace del piso, transición aún vigente). El token es la credencial: la
 * base saca de él el servicio y la unidad. Lanza si no se pudo leer.
 */
export async function enlaceApagado(
  token: string,
): Promise<{ hasta: string; hospital: string | null } | null> {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("enlace_apagado", { p_token: token });
  const fila = data?.[0];
  if (error) throw new Error(`enlace_apagado falló: ${error.message}`);
  if (!fila?.enlaces_hasta) return null;
  return { hasta: fila.enlaces_hasta, hospital: fila.hospital ?? null };
}

/**
 * Revoca la sesión anterior de este navegador (re-canje o entrada del jefe), solo si es del mismo
 * servicio y unidad que `nuevaId`: la sesión de dispositivo recién canjeada o el usuario de Auth
 * de la cuenta que acaba de entrar (app.revocar_sesion, 0801).
 */
export async function revocarSesion(sesionId: string, nuevaId: string): Promise<void> {
  const { error } = await clientePrivilegiado()
    .schema("app")
    .rpc("revocar_sesion", { sesion: sesionId, nueva: nuevaId });
  if (error) throw new Error(`revocar_sesion falló: ${error.message}`);
}

/**
 * Lo mismo, cuando ya entró quien sigue: dos intentos y nunca falla. Si no se pudo cerrar, quien entró
 * no tiene nada que hacer; queda en el registro del servidor, con la sesión que siguió abierta.
 */
export async function cerrarSesionAnterior(sesionId: string, nuevaId: string): Promise<void> {
  const cerrarla = () => revocarSesion(sesionId, nuevaId);
  await cerrarla()
    .catch(cerrarla)
    .catch((e: unknown) =>
      console.error(
        `La sesión anterior de este equipo sigue abierta (${sesionId}):`,
        e instanceof Error ? e.message : e,
      ),
    );
}

/**
 * Borra un usuario anónimo de Auth que no llegó a tener sesión de dispositivo (canje
 * fallido). No toca tablas de la app.
 */
export async function descartarUsuarioAnonimo(usuarioId: string): Promise<void> {
  const admin = clientePrivilegiado().auth.admin;
  const { data, error: errorLectura } = await admin.getUserById(usuarioId);
  if (errorLectura) throw new Error(`No se pudo leer el usuario: ${errorLectura.message}`);
  // Nunca borrar una cuenta con login (el jefe), aunque alguien pase su id por error.
  if (!data.user?.is_anonymous) return;
  const { error } = await admin.deleteUser(usuarioId);
  if (error) throw new Error(`No se pudo descartar el usuario anónimo: ${error.message}`);
}
