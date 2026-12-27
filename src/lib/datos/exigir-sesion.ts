import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  ambitoConNombre,
  destinoTrasCanje,
  RUTA_BIENVENIDA,
  RUTA_DESBLOQUEAR,
  RUTA_ENTRAR_JEFE,
  RUTA_JEFATURA,
  RUTA_SIN_ACCESO,
} from "@/lib/acceso/canje";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoDispositivo, jefeVigente, sesionVigente } from "@/lib/datos/sesion";

/**
 * Sin sesión vigente: si el dispositivo existe pero está bloqueado (0080), a desbloquear; si no,
 * a "pide el enlace". La base ya no deja leer ni escribir a una sesión bloqueada. Si no se pudo leer,
 * lanza: la pantalla de error ofrece reintentar (no es «sin acceso»).
 */
export async function fueraSinSesion(cliente: ClienteSupabase): Promise<never> {
  const dispositivo = await estadoDispositivo(cliente);
  if (dispositivo?.estado === "bloqueada" || dispositivo?.estado === "requiere_pin")
    redirect(RUTA_DESBLOQUEAR);
  if (dispositivo?.estado === "por_empezar") redirect(RUTA_BIENVENIDA);
  redirect(RUTA_SIN_ACCESO);
}

/**
 * Para las páginas con sesión de dispositivo: cliente del usuario y su sesión vigente.
 * Repite la comprobación del proxy (que es optimista); sin sesión, fuera. Si la página no es
 * para el ámbito de la sesión (`conNombre`: personal/quirófano o kiosko/pantalla), manda al
 * dispositivo a la suya. El jefe que entró con su cuenta no tiene sesión de dispositivo: va a
 * sus pantallas. `tambien`: otros ámbitos que la página admite (Mi acceso, el del proveedor de
 * material, 0819).
 */
export async function exigirSesion({
  conNombre,
  tambien = [],
}: {
  conNombre: boolean;
  tambien?: readonly string[];
}) {
  // Solo en la petición real: nunca en un prerender del App Shell para prefetch (la sesión
  // puede revocarse en cualquier momento y supabase-js lee la hora para validar el token).
  await connection();
  const cliente = await clienteServidor();
  const sesion = await sesionVigente(cliente);
  if (!sesion) {
    if (await jefeVigente(cliente)) redirect(RUTA_JEFATURA);
    return fueraSinSesion(cliente);
  }
  if (ambitoConNombre(sesion.ambito) !== conNombre && !tambien.includes(sesion.ambito)) {
    redirect(destinoTrasCanje(sesion.ambito, sesion.personal_declarado_id));
  }
  return { cliente, sesion };
}

/**
 * Para las pantallas de la jefatura: cliente con la cuenta del jefe y su ficha. Sin cuenta de
 * jefe vigente, a la entrada. La RLS (app.es_jefe) es la barrera real.
 */
export async function exigirJefe() {
  await connection();
  const cliente = await clienteServidor();
  const jefe = await jefeVigente(cliente);
  if (!jefe) redirect(RUTA_ENTRAR_JEFE);
  return { cliente, jefe };
}
