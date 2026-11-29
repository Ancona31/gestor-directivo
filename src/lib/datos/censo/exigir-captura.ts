import { redirect } from "next/navigation";
import { connection } from "next/server";
import { RUTA_SIN_ACCESO } from "@/lib/acceso/canje";
import { clienteServidor } from "@/lib/datos/servidor";
import { sesionDeCaptura, type SesionDeCaptura } from "./sesion";

/**
 * Para las pantallas del censo que capturan (embudo de ingreso, completar protocolo): personal
 * con su enlace (y su nombre elegido) o el jefe con su cuenta. Repite la comprobación del proxy;
 * sin sesión de captura, a "pide el enlace". La RLS de la base es la barrera real.
 */
export async function exigirCaptura(): Promise<{
  cliente: Awaited<ReturnType<typeof clienteServidor>>;
  captura: SesionDeCaptura;
}> {
  await connection();
  const cliente = await clienteServidor();
  const captura = await sesionDeCaptura(cliente).catch(() => null);
  if (!captura) redirect(RUTA_SIN_ACCESO);
  if (captura.tipo === "dispositivo" && !captura.personalId) redirect("/elige-nombre");
  return { cliente, captura };
}
