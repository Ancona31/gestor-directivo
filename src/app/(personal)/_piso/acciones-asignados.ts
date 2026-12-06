"use server";

import { leerMisAsignados, marcarAsignadosVistos } from "@/lib/datos/asignados";
import { clienteServidor } from "@/lib/datos/servidor";
import { porMarcarVistos, type AsignadoAMi } from "@/lib/dominio/asignados";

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

/**
 * «Visto» (0602): la pantalla del residente avisa qué pendientes asignados le acaba de mostrar (el
 * aviso o la franja). Los ids se limpian aquí y la base decide qué es suyo; la hora la pone ella.
 * Nunca falla hacia la pantalla: si no se pudo, se intenta la próxima vez que se muestre.
 */
export async function marcarVistosAccion(pendientes: unknown): Promise<boolean> {
  if (!Array.isArray(pendientes)) return false;
  const ids = porMarcarVistos(
    pendientes
      .filter((x): x is string => typeof x === "string")
      .map((pendienteId) => ({ pendienteId, vistaEn: null })),
    new Set(),
  );
  if (!ids.length) return false;
  try {
    await marcarAsignadosVistos(await clienteServidor(), ids);
    return true;
  } catch {
    return false;
  }
}
