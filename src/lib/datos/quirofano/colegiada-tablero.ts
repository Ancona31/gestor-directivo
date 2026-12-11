/**
 * Lecturas del tablero colegiado y del panel de la junta (Q4B, 0985), con el cliente de la
 * sesión. La unidad la pone la base (`app.colegiada_sesion()`), nunca el cliente; quien no ve la
 * colegiada (médico de base, residente, proveedor…) recibe nulo.
 *
 *  - leerTableroColegiado(desde, hasta)  `app.tablero_colegiado`: todas las salas de la unidad,
 *                                         el dueño de cada tramo y todas las cirugías.
 *  - leerPanelColegiada(ciclo)            `app.panel_colegiada`: asistentes, compromisos, revisión,
 *                                         suspendidas, solicitudes y resumen para cerrar.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { panelDeLaBase, type PanelColegiada } from "@/lib/dominio/quirofano/colegiada/panel";
import {
  tableroDeLaBase,
  type TableroColegiado,
} from "@/lib/dominio/quirofano/colegiada/tablero";

export async function leerTableroColegiado(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<TableroColegiado | null> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("tablero_colegiado", { p_desde: desde, p_hasta: hasta });
  if (error) {
    if (error.code === "42501") return null;
    throw new Error("No se pudo leer el tablero de la colegiada.");
  }
  return tableroDeLaBase(data);
}

export async function leerPanelColegiada(
  cliente: ClienteSupabase,
  ciclo: string,
): Promise<PanelColegiada | null> {
  const { data, error } = await cliente.schema("app").rpc("panel_colegiada", { p_ciclo: ciclo });
  if (error) {
    if (error.code === "42501" || error.code === "P0002") return null;
    throw new Error("No se pudo leer el panel de la colegiada.");
  }
  return panelDeLaBase(data);
}
