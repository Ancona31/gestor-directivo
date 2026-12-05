"use server";

import { leerMisAsignados } from "@/lib/datos/asignados";
import { clienteServidor } from "@/lib/datos/servidor";
import type { AsignadoAMi } from "@/lib/dominio/asignados";

/**
 * Aviso de asignados (0595): lo asignado a quien mira, para el aviso de lo nuevo. La pantalla la
 * llama cuando el canal en vivo dice «algo cambió» (o cada rato, sin canal). Una lectura pequeña
 * con la sesión de quien mira; la base decide el servicio y la persona. No escribe nada. Sin sesión
 * o sin red: null (la pantalla se queda con lo que tenía).
 */
export async function misAsignadosAccion(): Promise<AsignadoAMi[] | null> {
  try {
    return await leerMisAsignados(await clienteServidor());
  } catch {
    return null;
  }
}
