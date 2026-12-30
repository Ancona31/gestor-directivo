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
 *  - leerProcedimientos          el procedimiento planeado y el realizado de unas cirugías, con la
 *                                regla de la base (texto, nombre oficial CIE-9-MC; la lista del
 *                                servicio solo sin código) y su código. Tablas: cirugias,
 *                                cat_procedimientos, cat_cie9.
 *  - leerPorLiberar              lo que falta liberar de la programación oficial (app.mesa_oficial,
 *                                solo moderadores de la colegiada).
 *  - leerDiagnosticos            el diagnóstico (CIE-10, complemento, descripción oficial, lado)
 *                                de unas estancias.
 */
import { causaConGrupo } from "@/lib/dominio/quirofano/causas";
import { paredEnZona } from "@/lib/dominio/fechas";
import type { PartesDiagnostico } from "@/lib/dominio/censo/diagnostico";
import type { SuspensionFuente } from "@/lib/dominio/calendario-servicio/fuentes";
import { porLiberarOficial, type PorLiberar } from "@/lib/dominio/calendario-servicio/liberar";
import type { ClienteSupabase } from "./cookies";
import { leerResolverProcedimiento } from "./procedimiento-oficial";
import { leerOficial } from "./quirofano/mesa/oficial";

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
    .select(
      "id, cirugia_id, programacion_id, tipo, causa, detalle, registrada_en, resuelta_en, salida_estancia_id",
    )
    .is("anulada_en", null)
    // La que quitó el egreso sale del tablero (1529).
    .is("egreso_estancia_id", null)
    .gte("registrada_en", desde)
    .order("registrada_en", { ascending: false })
    .limit(100);
  if (error || !data?.length) return [];
  const cirugiaIds = [...new Set(data.map((s) => s.cirugia_id))];
  const progIds = [...new Set(data.map((s) => s.programacion_id).filter((x): x is string => !!x))];
  const [cirugias, programaciones, procedimientos] = await Promise.all([
    cliente.from("cirugias").select("id, paciente_id, estancia_id").in("id", cirugiaIds),
    progIds.length
      ? cliente
          .from("programaciones_quirofano")
          .select("id, sala_id, fecha, inicio, fin")
          .in("id", progIds)
      : Promise.resolve({
          data: [] as { id: string; sala_id: string; fecha: string; inicio: string; fin: string }[],
        }),
    leerProcedimientos(cliente, cirugiaIds),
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
      procedimiento: procedimientos.get(s.cirugia_id)?.planeado ?? "",
      cama: (c?.estancia_id && cama.get(c.estancia_id)) || null,
      registrada_en: s.registrada_en,
      registro,
      // Si su paciente ya egresó, no espera nada del jefe (1424).
      resuelta: (s.resuelta_en ?? s.salida_estancia_id) !== null,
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ProcedimientoLeido {
  /** Nombre del planeado (complemento o nombre oficial CIE-9-MC); "" si no hay. */
  planeado: string;
  /** Nombre del realizado (al cerrarla); "" si no hay. */
  realizado: string;
  /** Código CIE-9-MC del planeado y del realizado (1137); null si no hay. */
  planeadoCie9?: string | null;
  realizadoCie9?: string | null;
}

/**
 * Cirugía → nombre de su procedimiento planeado y realizado con la regla de la base (1137): el
 * complemento; si no, el nombre OFICIAL de su código (nunca el de la lista del servicio, salvo una
 * entrada sin código). La RLS deja ver solo las del servicio de la sesión. Si algo falla, el mapa
 * sale vacío (o sin los nombres oficiales).
 */
export async function leerProcedimientos(
  cliente: ClienteSupabase,
  cirugiaIds: readonly string[],
): Promise<Map<string, ProcedimientoLeido>> {
  const ids = [...new Set(cirugiaIds.filter((x) => UUID.test(x)))];
  if (!ids.length) return new Map();
  const { data, error } = await cliente
    .from("cirugias")
    .select(
      "id, procedimiento_planeado_texto, procedimiento_planeado_id, procedimiento_planeado_cie9, " +
        "procedimiento_realizado_texto, procedimiento_realizado_id, procedimiento_realizado_cie9",
    )
    .in("id", ids);
  if (error || !data) return new Map();
  const filas = data as unknown as {
    id: string;
    procedimiento_planeado_texto: string | null;
    procedimiento_planeado_id: string | null;
    procedimiento_planeado_cie9: string | null;
    procedimiento_realizado_texto: string | null;
    procedimiento_realizado_id: string | null;
    procedimiento_realizado_cie9: string | null;
  }[];
  const planeado = (f: (typeof filas)[number]) => ({
    texto: f.procedimiento_planeado_texto,
    id: f.procedimiento_planeado_id,
    cie9: f.procedimiento_planeado_cie9,
  });
  const realizado = (f: (typeof filas)[number]) => ({
    texto: f.procedimiento_realizado_texto,
    id: f.procedimiento_realizado_id,
    cie9: f.procedimiento_realizado_cie9,
  });
  const resolver = await leerResolverProcedimiento(
    cliente,
    filas.flatMap((f) => [planeado(f), realizado(f)]),
  );
  return new Map(
    filas.map((f) => {
      const p = resolver(planeado(f));
      const r = resolver(realizado(f));
      return [
        f.id,
        {
          planeado: p.nombre,
          realizado: r.nombre,
          planeadoCie9: p.cie9,
          realizadoCie9: r.nombre ? r.cie9 : null,
        },
      ];
    }),
  );
}

/** Estancia → su diagnóstico (CIE-10, complemento y lado). Si falla, vacío. */
export async function leerDiagnosticos(
  cliente: ClienteSupabase,
  estanciaIds: readonly string[],
): Promise<Map<string, PartesDiagnostico>> {
  const ids = [...new Set(estanciaIds.filter((x) => UUID.test(x)))];
  if (!ids.length) return new Map();
  const { data, error } = await cliente
    .from("estancias")
    .select("id, diagnostico_cie10, diagnostico_texto, lado")
    .in("id", ids);
  if (error || !data) return new Map();
  // La descripción oficial del CIE-10: el respaldo de un paciente de antes sin complemento (para no
  // pintar solo el código).
  const codigos = [...new Set(data.map((e) => e.diagnostico_cie10))].filter(
    (x): x is string => !!x,
  );
  const oficiales = codigos.length
    ? await cliente.from("cat_diagnosticos").select("cie10, descripcion").in("cie10", codigos)
    : null;
  const descripcion = new Map((oficiales?.data ?? []).map((d) => [d.cie10, d.descripcion]));
  return new Map(
    data.map((e) => [
      e.id,
      {
        cie10: e.diagnostico_cie10,
        complemento: e.diagnostico_texto,
        descripcion: e.diagnostico_cie10 ? (descripcion.get(e.diagnostico_cie10) ?? null) : null,
        lado: e.lado ?? null,
      },
    ]),
  );
}

/**
 * Lo que toca liberar ya, con la lectura de Quirófano. null: nada, la sesión no modera, el servicio
 * no tiene colegiada o no se pudo leer (el tablero sigue; la base decide igual al liberar).
 */
export async function leerPorLiberar(cliente: ClienteSupabase): Promise<PorLiberar | null> {
  try {
    const l = await leerOficial(cliente);
    return l && porLiberarOficial(l);
  } catch {
    return null;
  }
}
