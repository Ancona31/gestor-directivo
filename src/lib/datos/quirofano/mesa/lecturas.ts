/**
 * Lecturas de la mesa de la colegiada (1155) con el cliente que se reciba. La base ya devuelve las
 * formas de `src/lib/dominio/quirofano/mesa/tipos.ts` (camelCase); aquí solo se valida lo mínimo y
 * se devuelve null (o lista vacía) si la sesión no puede leer o algo falla. Sin Next.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  ActaMesa,
  BandejaMesa,
  CirugiaMesa,
  CompromisosMesa,
  ConfiguracionMesa,
  DiaMes,
  ItemCola,
  LecturaMesa,
  PresenteMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import type { LecturaCirugias } from "@/lib/dominio/quirofano/mesa/cirugias";
import { actaMesaDeLaBase } from "@/lib/dominio/quirofano/mesa/acta";
import { leerAlergias, type AlergiasPorProgramacion } from "../alergias";
import { esFecha, esId } from "./comun";

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

export async function leerMesaSemana(
  cliente: ClienteSupabase,
  d: { lunes: string },
): Promise<LecturaMesa | null> {
  if (!esFecha(d?.lunes)) return null;
  const { data, error } = await cliente.schema("app").rpc("mesa_semana", { p_lunes: d.lunes });
  if (error || !esObjeto(data) || !Array.isArray(data.turnos)) return null;
  return conAlergias(cliente, data as unknown as LecturaMesa);
}

const esSuya =
  (l: LecturaMesa) =>
  (c: CirugiaMesa | null): c is CirugiaMesa =>
    !!c && !!l.miServicioHospitalId && c.servicioHospitalId === l.miServicioHospitalId;

/** Las alergias, solo en las cirugías del servicio de quien mira: las de otro ni se piden. */
async function conAlergias(cliente: ClienteSupabase, l: LecturaMesa): Promise<LecturaMesa> {
  const fuera = l.fueraDeTurno ?? [];
  const suyas = [...l.turnos.flatMap((t) => t.espacios.map((e) => e.cirugia)), ...fuera].filter(
    esSuya(l),
  );
  if (!suyas.length) return l;
  const alergias = await leerAlergias(
    cliente,
    suyas.map((c) => c.programacionId),
  );
  return ponerAlergiasMesa(l, alergias);
}

export function ponerAlergiasMesa(l: LecturaMesa, alergias: AlergiasPorProgramacion): LecturaMesa {
  const suya = esSuya(l);
  const con = (c: CirugiaMesa) => ({ ...c, alergias: alergias(c.programacionId) });
  return {
    ...l,
    turnos: l.turnos.map((t) => ({
      ...t,
      espacios: t.espacios.map((e) => (suya(e.cirugia) ? { ...e, cirugia: con(e.cirugia) } : e)),
    })),
    fueraDeTurno: (l.fueraDeTurno ?? []).map((c) => (suya(c) ? con(c) : c)),
  };
}

export async function leerMesaMes(cliente: ClienteSupabase, d: { mes: string }): Promise<DiaMes[]> {
  if (!esFecha(d?.mes)) return [];
  const { data, error } = await cliente.schema("app").rpc("mesa_mes", { p_mes: d.mes });
  return error || !Array.isArray(data) ? [] : (data as unknown as DiaMes[]);
}

/**
 * Todas las cirugías de la semana (1256): el moderador, las de todos; un jefe, las de su servicio, con
 * sus alergias (las de quien modera se proyectan y traen a otros servicios: no las llevan).
 */
export async function leerCirugiasMesa(
  cliente: ClienteSupabase,
  d: { lunes: string },
): Promise<LecturaCirugias | null> {
  if (!esFecha(d?.lunes)) return null;
  const { data, error } = await cliente.schema("app").rpc("mesa_cirugias", { p_lunes: d.lunes });
  if (error || !esObjeto(data) || !Array.isArray(data.cirugias)) return null;
  const lista = data as unknown as LecturaCirugias;
  if (lista.alcance !== "servicio") return lista;
  const alergias = await leerAlergias(
    cliente,
    lista.cirugias.map((c) => c.programacionId),
  );
  return {
    ...lista,
    cirugias: lista.cirugias.map((c) => ({ ...c, alergias: alergias(c.programacionId) })),
  };
}

export async function leerColaMesa(
  cliente: ClienteSupabase,
  d: { servicioHospitalId?: string } = {},
): Promise<ItemCola[]> {
  if (d.servicioHospitalId !== undefined && !esId(d.servicioHospitalId)) return [];
  const { data, error } = await cliente
    .schema("app")
    .rpc("mesa_cola", d.servicioHospitalId ? { p_servicio_hospital: d.servicioHospitalId } : {});
  return error || !Array.isArray(data) ? [] : (data as unknown as ItemCola[]);
}

export async function leerBandejaMesa(cliente: ClienteSupabase): Promise<BandejaMesa> {
  const vacia: BandejaMesa = { porAutorizar: [], mePiden: [], propuestas: [] };
  const { data, error } = await cliente.schema("app").rpc("mesa_bandeja");
  if (error || !esObjeto(data)) return vacia;
  return { ...vacia, ...(data as unknown as BandejaMesa) };
}

export async function leerCompromisosMesa(
  cliente: ClienteSupabase,
  d: { cicloId?: string } = {},
): Promise<CompromisosMesa> {
  const vacio: CompromisosMesa = { cicloId: null, actuales: [], pasados: [] };
  if (d.cicloId !== undefined && !esId(d.cicloId)) return vacio;
  const { data, error } = await cliente
    .schema("app")
    .rpc("mesa_compromisos", d.cicloId ? { p_ciclo: d.cicloId } : {});
  if (error || !esObjeto(data)) return vacio;
  const x = data as unknown as CompromisosMesa;
  return { cicloId: x.cicloId ?? null, actuales: x.actuales ?? [], pasados: x.pasados ?? [] };
}

export async function leerPresentesMesa(
  cliente: ClienteSupabase,
  d: { cicloId: string },
): Promise<PresenteMesa[]> {
  if (!esId(d?.cicloId)) return [];
  const { data, error } = await cliente.schema("app").rpc("mesa_presentes", { p_ciclo: d.cicloId });
  return error || !Array.isArray(data) ? [] : (data as unknown as PresenteMesa[]);
}

export async function leerActaMesa(
  cliente: ClienteSupabase,
  d: { cicloId: string },
): Promise<ActaMesa | null> {
  if (!esId(d?.cicloId)) return null;
  const { data, error } = await cliente
    .schema("app")
    .rpc("mesa_acta_datos", { p_ciclo: d.cicloId });
  return error || !esObjeto(data) ? null : actaMesaDeLaBase(data);
}

export async function leerConfiguracionMesa(
  cliente: ClienteSupabase,
): Promise<ConfiguracionMesa | null> {
  const { data, error } = await cliente.schema("app").rpc("mesa_configuracion");
  return error || !esObjeto(data) ? null : (data as unknown as ConfiguracionMesa);
}
