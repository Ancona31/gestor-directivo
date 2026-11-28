import { redirect } from "next/navigation";
import { connection } from "next/server";
import { RUTA_SIN_ACCESO } from "@/lib/acceso/canje";
import { clienteServidor } from "@/lib/datos/servidor";
import { sesionVigente } from "@/lib/datos/sesion";

/**
 * Para las páginas de (personal): cliente del usuario y su sesión de dispositivo vigente.
 * Repite la comprobación del proxy (que es optimista); sin sesión, fuera.
 */
export async function exigirSesion() {
  // Solo en la petición real: nunca en un prerender del App Shell para prefetch (la sesión
  // puede revocarse en cualquier momento y supabase-js lee la hora para validar el token).
  await connection();
  const cliente = await clienteServidor();
  const sesion = await sesionVigente(cliente);
  if (!sesion) redirect(RUTA_SIN_ACCESO);
  return { cliente, sesion };
}
