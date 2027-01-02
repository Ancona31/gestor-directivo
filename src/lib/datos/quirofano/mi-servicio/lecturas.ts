/**
 * Lecturas de «Mi servicio» por bloques (1204) con el cliente que se reciba. La base ya devuelve las
 * formas de `src/lib/dominio/quirofano/mi-servicio/tipos.ts` (camelCase); aquí solo se valida lo
 * mínimo y se devuelve null (o lo vacío) si la sesión no puede leer o algo falla. Sin Next.
 */
import { compararPisoSugerido, conAcomodo } from "@/lib/dominio/quirofano/mi-servicio/cola";
import { leerEstadosPorId } from "@/lib/datos/material/pedido";
import type { EstadoEnLista } from "@/lib/material/pedido";
import { alergiasDe, type AlergiasQx } from "@/lib/dominio/quirofano/alergias";
import { leerAlergias, PACIENTE_CON_ALERGIAS, type AlergiasPorProgramacion } from "../alergias";
import { leerFechasVistas, type VistaPorProgramacion } from "../fechas-vistas";
import { leerPublicaciones } from "../publicacion";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  ColaMs,
  DiaMesMs,
  ItemColaMs,
  LecturaMiServicio,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import type { LeidoDeUnos } from "@/lib/dominio/quirofano/mi-servicio/unos";
import { esFecha } from "../mesa/comun";

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

export const COLA_VACIA: ColaMs = { piso: [], externa: [], suspendidas: [] };

/** La semana (desde su lunes) de las salas propias del servicio de la sesión. */
export async function leerMiServicioSemana(
  cliente: ClienteSupabase,
  d: { lunes: string },
): Promise<LecturaMiServicio | null> {
  if (!esFecha(d?.lunes)) return null;
  const { data, error } = await cliente.schema("app").rpc("ms_semana", { p_lunes: d.lunes });
  if (error || !esObjeto(data) || !Array.isArray(data.turnos) || !Array.isArray(data.salas))
    return null;
  return completarSemana(cliente, data as unknown as LecturaMiServicio);
}

/** Lo que no viene en `app.ms_semana`: material, alergias, cuándo vio su fecha y lo que cambió tras publicar. */
export async function completarSemana(
  cliente: ClienteSupabase,
  semana: LecturaMiServicio,
): Promise<LecturaMiServicio> {
  const { dias } = semana;
  // Lo que cambió tras publicar solo se pide si hay algún día publicado.
  const suyas = programacionesDelServicio(semana);
  const [lectura, alergias, vistas, publicaciones] = await Promise.all([
    conMaterial(cliente, semana),
    leerAlergias(cliente, suyas),
    leerFechasVistas(cliente, suyas),
    Object.keys(semana.publicados ?? {}).length
      ? leerPublicaciones(cliente, dias[0], dias.at(-1)!).catch(() => null)
      : null,
  ]);
  return {
    ...conLoDeSuPaciente(lectura, alergias, vistas),
    publicaciones: publicaciones?.dias ?? {},
  };
}

type ConDueno = { programacionId: string; servicioHospitalId: string };
const esDelServicio = (l: LecturaMiServicio) => (c: ConDueno) =>
  c.servicioHospitalId === l.servicio?.id;

/** Las del servicio, en sus salas y en la colegiada. Las de otro en un lugar prestado no se piden. */
function programacionesDelServicio(l: LecturaMiServicio): string[] {
  const enSala = l.turnos.flatMap((t) => [
    ...t.espacios.flatMap((e) => (e.cirugia && !e.prestamo ? [e.cirugia] : [])),
    ...(t.noRealizadas ?? []),
  ]);
  return [
    ...[...enSala, ...(l.fueraDeTurno ?? [])].filter(esDelServicio(l)),
    ...(l.franjaColegiada ?? []),
  ].map((c) => c.programacionId);
}

/** Las alergias y cuándo vio su fecha, solo en las del servicio. Una copia no trae cuándo la vio. */
export function conLoDeSuPaciente(
  l: LecturaMiServicio,
  alergias: AlergiasPorProgramacion,
  vistas: VistaPorProgramacion = () => undefined,
): LecturaMiServicio {
  const suya = esDelServicio(l);
  const con = <T extends ConDueno>(c: T): T =>
    suya(c) ? { ...c, alergias: alergias(c.programacionId), vistaEn: vistas(c.programacionId) } : c;
  return {
    ...l,
    turnos: l.turnos.map((t) => ({
      ...t,
      espacios: t.espacios.map((e) =>
        e.cirugia && !e.prestamo ? { ...e, cirugia: con(e.cirugia) } : e,
      ),
      noRealizadas: (t.noRealizadas ?? []).map(con),
    })),
    fueraDeTurno: (l.fueraDeTurno ?? []).map(con),
    franjaColegiada: (l.franjaColegiada ?? []).map((c) => ({
      ...c,
      alergias: alergias(c.programacionId),
      vistaEn: vistas(c.programacionId),
    })),
  };
}

/** Le pone su material a cada cirugía del servicio en la semana (también a las de la colegiada). */
async function conMaterial(
  cliente: ClienteSupabase,
  l: LecturaMiServicio,
): Promise<LecturaMiServicio> {
  const deColegiada = l.franjaColegiada ?? [];
  const { data } = deColegiada.length
    ? await cliente
        .from("programaciones_quirofano")
        .select("id, cirugia_id")
        .in(
          "id",
          deColegiada.map((c) => c.programacionId),
        )
    : { data: null };
  const cirugiaDe = new Map((data ?? []).map((p) => [p.id, p.cirugia_id]));
  const enSala = l.turnos.flatMap((t) => [
    ...t.espacios.flatMap((e) => (e.cirugia && !e.prestamo ? [e.cirugia] : [])),
    ...(t.noRealizadas ?? []),
  ]);
  const material = await leerEstadosPorId(cliente, {
    cirugias: [
      ...[...enSala, ...(l.fueraDeTurno ?? [])].map((c) => c.cirugiaId),
      ...cirugiaDe.values(),
    ].filter((id): id is string => !!id),
  });
  return ponerMaterial(l, material, cirugiaDe);
}

/** `cirugiaDe`: la cirugía de cada programación de la franja, que no la trae. */
export function ponerMaterial(
  l: LecturaMiServicio,
  material: ReadonlyMap<string, EstadoEnLista>,
  cirugiaDe: ReadonlyMap<string, string | null>,
): LecturaMiServicio {
  if (!material.size) return l;
  const con = <T extends { cirugiaId: string }>(c: T): T => {
    const m = material.get(c.cirugiaId);
    return m ? { ...c, materialPedido: m } : c;
  };
  return {
    ...l,
    turnos: l.turnos.map((t) => ({
      ...t,
      espacios: t.espacios.map((e) => (e.cirugia ? { ...e, cirugia: con(e.cirugia) } : e)),
      noRealizadas: (t.noRealizadas ?? []).map(con),
    })),
    fueraDeTurno: (l.fueraDeTurno ?? []).map(con),
    franjaColegiada: (l.franjaColegiada ?? []).map((c) => {
      const m = material.get(cirugiaDe.get(c.programacionId) ?? "");
      return m ? { ...c, materialPedido: m } : c;
    }),
  };
}

/**
 * El mes (cualquier día del mes): conteos, libres, lo ocupado de cada turno, festivos y publicados por
 * día. Una sola lectura para computadora, plegable y teléfono; null si no se pudo leer.
 */
export async function leerMiServicioMes(
  cliente: ClienteSupabase,
  d: { mes: string },
): Promise<DiaMesMs[] | null> {
  if (!esFecha(d?.mes)) return null;
  const { data, error } = await cliente.schema("app").rpc("ms_mes", { p_mes: d.mes });
  return error || !Array.isArray(data) ? null : (data as unknown as DiaMesMs[]);
}

/** La cola «Por programar»: Piso, Consulta externa y Suspendidas, en su orden de siempre. */
export async function leerColaMiServicio(cliente: ClienteSupabase): Promise<ColaMs> {
  const { data, error } = await cliente.schema("app").rpc("ms_cola");
  if (error || !esObjeto(data)) return COLA_VACIA;
  const cola = await completarCola(cliente, data);
  return {
    ...cola,
    piso: conAcomodo(cola.piso.sort(compararPisoSugerido)),
    externa: conAcomodo(cola.externa),
  };
}

/** Lo que no viene en `app.ms_cola`: el complemento del diagnóstico, las alergias y el material. Sin ordenar. */
async function completarCola(
  cliente: ClienteSupabase,
  data: Record<string, unknown>,
): Promise<ColaMs> {
  const lista = (k: keyof ColaMs) =>
    Array.isArray(data[k]) ? (data[k] as unknown as ColaMs[typeof k]) : [];
  const ids = (l: ItemColaMs[], tipo: string) =>
    l.filter((i) => i.ref.tipo === tipo).map((i) => i.ref.id);
  const todos = [...lista("piso"), ...lista("externa"), ...lista("suspendidas")];
  const [expediente, material] = await Promise.all([
    leerDelExpediente(cliente, ids(todos, "estancia"), ids(todos, "cirugia")),
    leerEstadosPorId(cliente, {
      estancias: ids(todos, "estancia"),
      cirugias: ids(todos, "cirugia"),
    }),
  ]);
  const con = (i: ItemColaMs): ItemColaMs => ({
    ...i,
    ...(expediente.get(i.ref.id) ?? { diagnostico: null, alergias: "no_leido" as const }),
    materialPedido: material.get(i.ref.id),
  });
  return {
    piso: lista("piso").map(con),
    externa: lista("externa").map(con),
    suspendidas: lista("suspendidas").map(con),
  };
}

/** Lo que trae `app.ms_renglones`, con lo suyo completo. */
export type RenglonesMs = Omit<LeidoDeUnos, "semana"> & {
  cursor: string;
  semana: LecturaMiServicio | null;
};

/** Solo unos pacientes o cirugías: sus renglones de la cola y los días de la semana donde salen. null: no se pudo. */
export async function leerRenglonesMs(
  cliente: ClienteSupabase,
  d: { ids: string[]; dias: string[]; lunes: string },
): Promise<RenglonesMs | null> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("ms_renglones", { p_ids: d.ids, p_lunes: d.lunes, p_dias: d.dias });
  if (error || !esObjeto(data) || typeof data.cursor !== "string" || !esObjeto(data.cola))
    return null;
  const r = data as unknown as RenglonesMs;
  const [cola, semana] = await Promise.all([
    completarCola(cliente, data.cola),
    r.semana && completarSemana(cliente, r.semana),
  ]);
  return { ...r, cola, semana };
}

interface DelExpediente {
  /** El complemento tal como se escribió (las colas de antes ponen el del catálogo). */
  diagnostico: string | null;
  alergias: AlergiasQx;
}

/** El complemento del diagnóstico y las alergias de los de la cola, en la misma lectura. */
async function leerDelExpediente(
  cliente: ClienteSupabase,
  estancias: string[],
  cirugias: string[],
): Promise<Map<string, DelExpediente>> {
  const [internados, enCola] = await Promise.all([
    estancias.length
      ? cliente
          .from("estancias")
          .select(`id, diagnostico_texto, ${PACIENTE_CON_ALERGIAS}`)
          .in("id", estancias)
          .eq("pacientes.estancias.pendientes.tipo", "preguntar_alergias")
          .then((r) => r.data ?? [])
      : [],
    cirugias.length
      ? cliente
          .from("cirugias")
          .select(`id, diagnostico_texto, ${PACIENTE_CON_ALERGIAS}`)
          .in("id", cirugias)
          .eq("pacientes.estancias.pendientes.tipo", "preguntar_alergias")
          .then((r) => r.data ?? [])
      : [],
  ]);
  return new Map(
    [...internados, ...enCola].map((f) => [
      f.id,
      {
        diagnostico: f.diagnostico_texto?.trim() || null,
        alergias: alergiasDe({ paciente: f.pacientes }),
      },
    ]),
  );
}
