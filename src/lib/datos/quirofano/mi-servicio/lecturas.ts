/**
 * Lecturas de «Mi servicio» por bloques (1204) con el cliente que se reciba. La base ya devuelve las
 * formas de `src/lib/dominio/quirofano/mi-servicio/tipos.ts` (camelCase); aquí solo se valida lo
 * mínimo y se devuelve null (o lo vacío) si la sesión no puede leer o algo falla. Sin Next.
 */
import { sumarDias } from "@/lib/dominio/quirofano/dia";
import { leerPublicaciones } from "../publicacion";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  ColaMs,
  DiaMesMs,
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
  const { data, error } = await cliente.schema("app").rpc("ms_cola");
  if (error || !esObjeto(data)) return COLA_VACIA;
  const lista = (k: keyof ColaMs) =>
    Array.isArray(data[k]) ? (data[k] as unknown as ColaMs[typeof k]) : [];
  return { piso: lista("piso"), externa: lista("externa"), suspendidas: lista("suspendidas") };
}
