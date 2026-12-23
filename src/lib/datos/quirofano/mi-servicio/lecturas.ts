/**
 * Lecturas de «Mi servicio» por bloques (1204) con el cliente que se reciba. La base ya devuelve las
 * formas de `src/lib/dominio/quirofano/mi-servicio/tipos.ts` (camelCase); aquí solo se valida lo
 * mínimo y se devuelve null (o lo vacío) si la sesión no puede leer o algo falla. Sin Next.
 */
import { sumarDias } from "@/lib/dominio/quirofano/dia";
import { compararPisoSugerido, conAcomodo } from "@/lib/dominio/quirofano/mi-servicio/cola";
import { leerColaPiso } from "../programacion";
import { leerPublicaciones } from "../publicacion";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  ColaMs,
  DiaMesMs,
  ItemColaMs,
  LecturaMiServicio,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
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
  const [{ data, error }, publicaciones] = await Promise.all([
    cliente.schema("app").rpc("ms_semana", { p_lunes: d.lunes }),
    leerPublicaciones(cliente, d.lunes, sumarDias(d.lunes, 6)).catch(() => null),
  ]);
  if (error || !esObjeto(data) || !Array.isArray(data.turnos) || !Array.isArray(data.salas))
    return null;
  return {
    ...(data as unknown as LecturaMiServicio),
    publicaciones: publicaciones?.dias ?? {},
  };
}

/** El mes (cualquier día del mes): conteos, libres, festivos y publicados por día. */
export async function leerMiServicioMes(
  cliente: ClienteSupabase,
  d: { mes: string },
): Promise<DiaMesMs[]> {
  if (!esFecha(d?.mes)) return [];
  const { data, error } = await cliente.schema("app").rpc("ms_mes", { p_mes: d.mes });
  return error || !Array.isArray(data) ? [] : (data as unknown as DiaMesMs[]);
}

/** La cola «Por programar»: Piso, Consulta externa y Suspendidas, en su orden de siempre. */
export async function leerColaMiServicio(cliente: ClienteSupabase): Promise<ColaMs> {
  // El reloj de cadera y la causa de la suspensión vienen de las colas de siempre.
  const [{ data, error }, piso, suspendidas] = await Promise.all([
    cliente.schema("app").rpc("ms_cola"),
    leerColaPiso(cliente).catch(() => []),
    leerSuspensiones(cliente),
  ]);
  if (error || !esObjeto(data)) return COLA_VACIA;
  const lista = (k: keyof ColaMs) =>
    Array.isArray(data[k]) ? (data[k] as unknown as ColaMs[typeof k]) : [];
  const reloj = new Map(piso.map((p) => [p.estancia_id, p.reloj?.horas ?? null]));
  return {
    piso: conAcomodo(
      lista("piso")
        .map((i) => ({ ...i, relojHoras: reloj.get(i.ref.id) ?? null }))
        .sort(compararPisoSugerido),
    ),
    externa: conAcomodo(lista("externa")),
    suspendidas: lista("suspendidas").map((i) => ({
      ...i,
      suspension: suspendidas.get(i.ref.id) ?? null,
    })),
  };
}

type Suspension = NonNullable<ItemColaMs["suspension"]>;

async function leerSuspensiones(cliente: ClienteSupabase): Promise<Map<string, Suspension>> {
  const out = new Map<string, Suspension>();
  const { data } = await cliente.schema("app").rpc("cola_suspendidas");
  for (const x of Array.isArray(data) ? data : []) {
    if (!esObjeto(x) || !esObjeto(x.suspension) || typeof x.cirugia_id !== "string") continue;
    const s = x.suspension;
    out.set(x.cirugia_id, {
      fecha: String(s.fecha ?? ""),
      causa: String(s.causa_texto ?? ""),
      falta: typeof s.que_falta === "string" && s.que_falta.trim() ? s.que_falta.trim() : null,
    });
  }
  return out;
}
