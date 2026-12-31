"use server";

import { marcarAsignadosVistos } from "@/lib/datos/asignados";
import { clienteServidor } from "@/lib/datos/servidor";
import { porMarcarVistos } from "@/lib/dominio/asignados";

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
