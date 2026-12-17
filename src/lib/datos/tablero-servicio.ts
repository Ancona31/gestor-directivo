/**
 * Lecturas nuevas del Tablero del servicio (acomodo «Híbrido»), con el cliente de la sesión: la RLS
 * de cada tabla deja ver solo lo del servicio de la sesión (nunca viene del cliente). Lo demás del
 * tablero se lee con las funciones que ya existen (Quirófano, censo, guardias, jefatura).
 *
 *  - leerSuspensionesRecientes   suspendidas y canceladas registradas desde un instante, con la
 *                                programación que liberaron (sala y hora), el paciente y el
 *                                procedimiento. Tablas: cirugia_suspensiones, cirugias, pacientes,
 *                                estancias, programaciones_quirofano (todas «L-S» del servicio).
 *  - leerLetrasDeGuardia         la guardia de cada día de un rango (app.calendario_guardias).
 */
import { causaConGrupo } from "@/lib/dominio/quirofano/causas";
import { paredEnZona } from "@/lib/dominio/fechas";
import type { SuspensionFuente } from "@/lib/dominio/calendario-servicio/fuentes";
import type { ClienteSupabase } from "./cookies";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export interface SuspensionReciente extends SuspensionFuente {
  /** Hora de pared del registro en la zona de la unidad. */
  registro: string;
  /** Ya se reprogramó (solo una suspendida). */
  resuelta: boolean;
}

/**
 * Suspendidas y canceladas (no anuladas) registradas desde `desde` (ISO). La sala sale del mapa
 * `salas` (id → nombre, el de `app.tablero_servicio`); las horas, en la zona de la unidad. Si una
 * lectura secundaria falla, el renglón sale sin ese dato. Si la principal falla, [].
 */
export async function leerSuspensionesRecientes(
  cliente: ClienteSupabase,
  desde: string,
  zona: string,
  salas: ReadonlyMap<string, string> = new Map(),
): Promise<SuspensionReciente[]> {
  if (!Number.isFinite(Date.parse(desde))) return [];
  const { data, error } = await cliente
    .from("cirugia_suspensiones")
    .select("id, cirugia_id, programacion_id, tipo, causa, detalle, registrada_en, resuelta_en")
    .is("anulada_en", null)
    .gte("registrada_en", desde)
    .order("registrada_en", { ascending: false })
    .limit(100);
  if (error || !data?.length) return [];
  const cirugiaIds = [...new Set(data.map((s) => s.cirugia_id))];
  const progIds = [...new Set(data.map((s) => s.programacion_id).filter((x): x is string => !!x))];
  const [cirugias, programaciones] = await Promise.all([
    cliente
      .from("cirugias")
      .select("id, paciente_id, estancia_id, procedimiento_planeado_texto")
      .in("id", cirugiaIds),
    progIds.length
      ? cliente
          .from("programaciones_quirofano")
          .select("id, sala_id, fecha, inicio, fin")
          .in("id", progIds)
      : Promise.resolve({
          data: [] as { id: string; sala_id: string; fecha: string; inicio: string; fin: string }[],
        }),
  ]);
  const cx = new Map((cirugias.data ?? []).map((c) => [c.id, c]));
  const prog = new Map((programaciones.data ?? []).map((p) => [p.id, p]));
  const pacienteIds = [...new Set([...cx.values()].map((c) => c.paciente_id))];
  const estanciaIds = [
    ...new Set([...cx.values()].map((c) => c.estancia_id).filter((x): x is string => !!x)),
  ];
  const [pacientes, estancias] = await Promise.all([
    pacienteIds.length
      ? cliente.from("pacientes").select("id, nombre_completo").in("id", pacienteIds)
      : Promise.resolve({ data: [] as { id: string; nombre_completo: string }[] }),
    estanciaIds.length
      ? cliente.from("estancias").select("id, cama").in("id", estanciaIds)
      : Promise.resolve({ data: [] as { id: string; cama: string | null }[] }),
  ]);
  const nombre = new Map((pacientes.data ?? []).map((p) => [p.id, p.nombre_completo]));
  const cama = new Map((estancias.data ?? []).map((e) => [e.id, e.cama]));
  const pared = (iso: string) => paredEnZona(new Date(iso), zona);
  return data.map((s) => {
    const c = cx.get(s.cirugia_id);
    const p = s.programacion_id ? prog.get(s.programacion_id) : undefined;
    const registro = pared(s.registrada_en);
    return {
      id: s.id,
      cirugia_id: s.cirugia_id,
      tipo: s.tipo === "cancelada" ? "cancelada" : "suspendida",
      causa: causaConGrupo(s.causa) ?? s.causa,
      detalle: s.detalle,
      fecha: p?.fecha ?? registro.slice(0, 10),
      inicio: p ? pared(p.inicio).slice(11, 16) : null,
      fin: p ? pared(p.fin).slice(11, 16) : null,
      sala: p ? (salas.get(p.sala_id) ?? null) : null,
      paciente: (c && nombre.get(c.paciente_id)) || "Paciente",
      procedimiento: c?.procedimiento_planeado_texto ?? "",
      cama: (c?.estancia_id && cama.get(c.estancia_id)) || null,
      registrada_en: s.registrada_en,
      registro,
      resuelta: s.resuelta_en !== null,
    };
  });
}

/** Fecha → nombre de la guardia de ese día (null sin rotación). Si falla, {}. */
export async function leerLetrasDeGuardia(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<Record<string, string | null>> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) return {};
  const { data, error } = await cliente.schema("app").rpc("calendario_guardias", { desde, hasta });
  if (error || !Array.isArray(data)) return {};
  const out: Record<string, string | null> = {};
  for (const d of data as { dia?: unknown; guardia?: { nombre?: unknown } | null }[])
    if (typeof d.dia === "string")
      out[d.dia] = typeof d.guardia?.nombre === "string" ? d.guardia.nombre : null;
  return out;
}
