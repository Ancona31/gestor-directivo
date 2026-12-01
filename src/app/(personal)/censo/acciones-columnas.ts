"use server";

import { refresh } from "next/cache";
import { ErrorCenso, ordenarColumnasCenso } from "@/lib/datos/censo";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { esOrdenable, type ColumnaOrdenable } from "@/lib/dominio/censo/columnas";

export type ResultadoOrden = { ok: true; orden: ColumnaOrdenable[] } | { ok: false; error: string };

/**
 * Orden de las columnas del censo (0206): solo el jefe. La base es la barrera (app.es_jefe y el
 * servicio de la sesión); aquí solo se da un mensaje claro. `null` restablece el de fábrica.
 */
export async function ordenarColumnasAccion(orden: string[] | null): Promise<ResultadoOrden> {
  if (orden !== null && (!Array.isArray(orden) || !orden.every((c) => esOrdenable(c))))
    return { ok: false, error: "Ese orden de columnas no es válido." };
  const cliente = await clienteServidor();
  const j = await jefeVigente(cliente).catch(() => null);
  if (!j) return { ok: false, error: "Solo la jefatura ordena las columnas del censo." };
  try {
    const vigente = await ordenarColumnasCenso(cliente, orden as ColumnaOrdenable[] | null);
    refresh();
    return { ok: true, orden: vigente };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof ErrorCenso ? e.message : "No se pudo guardar el orden. Vuelve a intentarlo.",
    };
  }
}
