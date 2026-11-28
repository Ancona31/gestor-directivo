import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/tipos/bd";
import { entornoPublicoSupabase } from "@/lib/datos/entorno";

/**
 * ÚNICO lugar con la clave secreta de Supabase (AUDITORIA §5.2). Salta toda la RLS: aquí
 * solo se llaman las funciones app.* del acceso sin login, que validan por su cuenta.
 * La regla de ESLint de `privilegiado/` impide importarlo fuera de las rutas permitidas.
 */

export type Ambito = Database["public"]["Enums"]["ambito_acceso"];
export type SesionCanjeada = Database["public"]["Tables"]["sesiones_dispositivo"]["Row"];

function claveSecreta(): string {
  const clave = process.env.SUPABASE_SECRET_KEY;
  if (!clave) throw new Error("Falta SUPABASE_SECRET_KEY (ver .env.example).");
  return clave;
}

function clientePrivilegiado() {
  const { url } = entornoPublicoSupabase();
  return createClient<Database>(url, claveSecreta(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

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

/** Genera (o regenera) el enlace de un ámbito; devuelve el token en claro una sola vez. */
export async function crearEnlace(servicioId: string, ambito: Ambito): Promise<string> {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("crear_enlace", { servicio: servicioId, ambito });
  if (error || !data) throw new Error(`crear_enlace falló: ${error?.message ?? "sin token"}`);
  return data;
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
}): Promise<SesionCanjeada | null> {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("canjear_enlace", {
      token: entrada.token,
      usuario: entrada.usuarioId,
      navegador: entrada.navegador ?? "",
      ip: entrada.ip,
    });
  if (error?.code === "28000") return null;
  if (error || !data) throw new Error(`canjear_enlace falló: ${error?.message ?? "sin sesión"}`);
  return data;
}

/** Revoca una sesión de dispositivo (celular perdido, residente que rotó, re-canje). */
export async function revocarSesion(sesionId: string): Promise<void> {
  const { error } = await clientePrivilegiado()
    .schema("app")
    .rpc("revocar_sesion", { sesion: sesionId });
  if (error) throw new Error(`revocar_sesion falló: ${error.message}`);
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
