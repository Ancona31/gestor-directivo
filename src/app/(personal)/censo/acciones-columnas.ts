"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { apagarColumnasCenso, ErrorCenso, ordenarColumnasCenso } from "@/lib/datos/censo";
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
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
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

export type ResultadoApagadas =
  { ok: true; apagadas: ColumnaOrdenable[] } | { ok: false; error: string };

/**
 * Qué columnas lleva el censo del servicio (0218): solo el jefe; las apagadas no salen en la
 * pantalla de nadie ni en el impreso. `null` vuelve a las de fábrica (solo «#» apagada).
 */
export async function apagarColumnasAccion(apagadas: string[] | null): Promise<ResultadoApagadas> {
  if (apagadas !== null && (!Array.isArray(apagadas) || !apagadas.every((c) => esOrdenable(c))))
    return { ok: false, error: "Esas columnas no son válidas." };
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: "Solo la jefatura decide las columnas del censo." };
  try {
    const vigentes = await apagarColumnasCenso(cliente, apagadas as ColumnaOrdenable[] | null);
    refresh();
    return { ok: true, apagadas: vigentes };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof ErrorCenso
          ? e.message
          : "No se pudieron guardar las columnas. Vuelve a intentarlo.",
    };
  }
}
