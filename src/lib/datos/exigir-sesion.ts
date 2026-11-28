import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ambitoConNombre, destinoTrasCanje, RUTA_SIN_ACCESO } from "@/lib/acceso/canje";
import { clienteServidor } from "@/lib/datos/servidor";
import { sesionVigente } from "@/lib/datos/sesion";

/**
 * Para las páginas con sesión de dispositivo: cliente del usuario y su sesión vigente.
 * Repite la comprobación del proxy (que es optimista); sin sesión, fuera. Si la página no es
 * para el ámbito de la sesión (`conNombre`: personal/quirófano o kiosko/pantalla), manda al
 * dispositivo a la suya.
 */
export async function exigirSesion({ conNombre }: { conNombre: boolean }) {
  // Solo en la petición real: nunca en un prerender del App Shell para prefetch (la sesión
  // puede revocarse en cualquier momento y supabase-js lee la hora para validar el token).
  await connection();
  const cliente = await clienteServidor();
  const sesion = await sesionVigente(cliente);
  if (!sesion) redirect(RUTA_SIN_ACCESO);
  if (ambitoConNombre(sesion.ambito) !== conNombre) {
    redirect(destinoTrasCanje(sesion.ambito, sesion.personal_declarado_id));
  }
  return { cliente, sesion };
}
