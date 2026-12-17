/**
 * Lecturas del tablero colegiado y del panel de la junta (E4B, 0989), con el cliente de la
 * sesión. La unidad la pone la base (`app.colegiada_sesion()`), nunca el cliente; quien no ve la
 * colegiada (médico de base, residente, proveedor…) recibe nulo.
 *
 *  - leerTableroColegiado(desde, hasta)  `app.tablero_colegiado`: todas las salas de la unidad,
 *                                         el dueño de cada tramo y todas las cirugías.
 *  - leerPanelColegiada(ciclo)            `app.panel_colegiada`: asistentes, compromisos, revisión,
 *                                         suspendidas, solicitudes y resumen para cerrar.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { encabezadoCiclo, type EstadoColegiada } from "@/lib/dominio/quirofano/ciclo";
import { diaSemana, lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import type { FaseCiclo } from "@/lib/dominio/quirofano/tipos";
import { panelDeLaBase, type PanelColegiada } from "@/lib/dominio/quirofano/colegiada/panel";
import { tableroDeLaBase, type TableroColegiado } from "@/lib/dominio/quirofano/colegiada/tablero";

export async function leerTableroColegiado(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<TableroColegiado | null> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("tablero_colegiado", { p_desde: desde, p_hasta: hasta });
  if (error) {
    if (codigoDeSqlstate(error.code) === "sin_permiso") return null;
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
    const codigo = codigoDeSqlstate(error.code);
    if (codigo === "sin_permiso" || codigo === "no_encontrado") return null;
    throw new Error("No se pudo leer el panel de la colegiada.");
  }
  return panelDeLaBase(data);
}

/**
 * Las cirugías de la cola de consulta externa que ya tienen una solicitud de «agregar» pendiente
 * (1007; decidido por Ángel, 16-dic-2026): la lista las marca «Ya solicitado» hasta que el
 * moderador conteste. Lectura directa con la sesión: la política de la tabla deja ver solo lo de
 * la unidad de quien ve la colegiada; la base es la que impide pedirlas dos veces.
 */
export async function leerAgregarPendientes(cliente: ClienteSupabase): Promise<string[]> {
  const { data, error } = await cliente
    .from("colegiada_solicitudes_cambio")
    .select("propuesta")
    .eq("tipo", "agregar")
    .eq("estado", "pendiente");
  if (error) throw new Error("No se pudieron leer las solicitudes pendientes.");
  const ids: string[] = [];
  for (const f of data ?? []) {
    const p = f.propuesta as { cirugia_id?: unknown } | null;
    if (p && typeof p.cirugia_id === "string") ids.push(p.cirugia_id);
  }
  return ids;
}

/** Todo lo que pinta la pantalla del tablero colegiado de una vez (las dos rutas que lo usan). */
export interface CargaColegiado {
  tablero: TableroColegiado;
  panel: PanelColegiada | null;
  estado: EstadoColegiada;
  /** El momento del ciclo vigente para la píldora de la barra (con su detalle al tocar). */
  momento: { fase: FaseCiclo; texto: string } | null;
  /** La huella de Quirófano en vivo del rango, leída ANTES que los datos. */
  huella: string | null;
  /** El día con que abre (la semana que reparte la colegiada vigente, o hoy). */
  centro: string;
}

const FECHA_PEDIDA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Lee el tablero colegiado alrededor del día pedido (o de la semana que reparte la colegiada
 * vigente): la semana anterior, la del día y las dos siguientes (28 días: lo que admite la base es
 * 31). Nulo para quien no ve la colegiada (médicos de base, residentes, proveedor…).
 */
export async function cargarTableroColegiado(
  cliente: ClienteSupabase,
  fechaPedida: string | null,
): Promise<CargaColegiado | null> {
  const estado = await leerEstadoColegiada(cliente).catch(() => null);
  if (!estado || !estado.estrenado) return null;
  const v = estado.vigente;
  const hoy = estado.hoy;
  const centro =
    fechaPedida && FECHA_PEDIDA.test(fechaPedida)
      ? fechaPedida
      : v && v.hasta >= hoy
        ? v.desde > hoy
          ? v.desde
          : hoy
        : diaSemana(hoy) === 0
          ? sumarDias(hoy, 1)
          : hoy;
  const desde = sumarDias(lunesDe(centro), -7);
  const hasta = sumarDias(desde, 27);
  // La huella ANTES que los datos (un cambio en medio, a lo más, pide una lectura de más).
  const { data: huella } = await cliente
    .schema("app")
    .rpc("quirofano_version", { p_desde: desde, p_hasta: hasta });
  const [tablero, panel] = await Promise.all([
    leerTableroColegiado(cliente, desde, hasta),
    v ? leerPanelColegiada(cliente, v.id).catch(() => null) : Promise.resolve(null),
  ]);
  if (!tablero) return null;
  const e = encabezadoCiclo(estado);
  return {
    tablero,
    panel,
    estado,
    momento: {
      fase: e.fase,
      texto: [e.titulo, e.semana ? `Semana: ${e.semana}.` : null].filter(Boolean).join(". "),
    },
    huella: typeof huella === "string" ? huella : null,
    centro,
  };
}
