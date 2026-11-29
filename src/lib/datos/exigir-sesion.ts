import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  ambitoConNombre,
  destinoTrasCanje,
  RUTA_ENTRAR_JEFE,
  RUTA_JEFATURA,
  RUTA_SIN_ACCESO,
} from "@/lib/acceso/canje";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente, sesionVigente } from "@/lib/datos/sesion";

/**
 * Para las páginas con sesión de dispositivo: cliente del usuario y su sesión vigente.
 * Repite la comprobación del proxy (que es optimista); sin sesión, fuera. Si la página no es
 * para el ámbito de la sesión (`conNombre`: personal/quirófano o kiosko/pantalla), manda al
 * dispositivo a la suya. El jefe que entró con su cuenta no tiene sesión de dispositivo: va a
 * sus pantallas.
 */
export async function exigirSesion({ conNombre }: { conNombre: boolean }) {
  // Solo en la petición real: nunca en un prerender del App Shell para prefetch (la sesión
  // puede revocarse en cualquier momento y supabase-js lee la hora para validar el token).
  await connection();
  const cliente = await clienteServidor();
  const sesion = await sesionVigente(cliente);
  if (!sesion) {
    if (await jefeVigente(cliente).catch(() => null)) redirect(RUTA_JEFATURA);
    redirect(RUTA_SIN_ACCESO);
  }
  if (ambitoConNombre(sesion.ambito) !== conNombre) {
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
