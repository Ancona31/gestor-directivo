/**
 * Pendientes recurrentes (0599): envoltorios de las funciones de la base con la sesión de quien
 * mira. La base toma el servicio y la persona de la sesión y decide la hora (nadie de la app elige
 * qué periodo es). Nunca con la clave de servicio.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { errorCenso } from "@/lib/datos/censo/errores";
import type { Json } from "@/tipos/bd";
import type { TipoPendiente } from "@/lib/dominio/censo";
import type {
  FrecuenciaSerie,
  OpcionesSerie,
  ResumenSerie,
} from "@/lib/dominio/pendientes-recurrentes";

type Rpc = (n: string, a?: unknown) => PromiseLike<{ data: unknown; error: unknown }>;

async function llamar(
  cliente: ClienteSupabase,
  nombre: string,
  args?: Record<string, unknown>,
): Promise<unknown> {
  const esquema = cliente.schema("app") as unknown as { rpc: Rpc };
  const limpio = args
    ? Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== null))
    : undefined;
  const { data, error } = await esquema.rpc(nombre, limpio);
  if (error) throw errorCenso(error as Parameters<typeof errorCenso>[0]);
  return data;
}

export interface SerieCreada {
  serieId: string;
  pendienteId: string | null;
  repetida: boolean;
}

/** Pide un pendiente que se repite; nace de inmediato la vuelta del periodo en curso. */
export async function crearSerie(
  cliente: ClienteSupabase,
  estanciaId: string,
  pedido: { tipo: TipoPendiente; descripcion?: string; datos?: Record<string, Json> },
  opciones: OpcionesSerie,
  quien: { para?: string | null; prioritario?: boolean; clave?: string } = {},
): Promise<SerieCreada> {
  const r = (await llamar(cliente, "fn_serie_crear", {
    p_estancia: estanciaId,
    p_tipo: pedido.tipo,
    p_descripcion: pedido.descripcion,
    p_datos: pedido.datos,
    p_frecuencia: opciones.frecuencia,
    p_hasta: opciones.hasta,
    p_veces: opciones.hasta === "veces" ? opciones.veces : undefined,
    p_hasta_fecha: opciones.hasta === "fecha" ? opciones.hastaFecha : undefined,
    p_exige_foto: opciones.exigeFoto,
    p_para: quien.para,
    p_prioritario: quien.prioritario || undefined,
    p_clave: quien.clave,
  })) as { serie_id?: string; pendiente_id?: string | null; repetida?: boolean } | null;
  return {
    serieId: String(r?.serie_id ?? ""),
    pendienteId: r?.pendiente_id ?? null,
    repetida: r?.repetida === true,
  };
}

export type AccionSerie = "pausar" | "reanudar" | "frecuencia" | "terminar";

/** Pausar, reanudar, cambiar la frecuencia (aplica al terminar la vuelta en curso) o terminar. */
export async function cambiarSerie(
  cliente: ClienteSupabase,
  serieId: string,
  accion: AccionSerie,
  opciones: { frecuencia?: FrecuenciaSerie; clave?: string } = {},
): Promise<{ repetida: boolean }> {
  const r = (await llamar(cliente, "fn_serie_cambiar", {
    p_serie: serieId,
    p_accion: accion,
    p_frecuencia: opciones.frecuencia,
    p_clave: opciones.clave,
  })) as { repetida?: boolean } | null;
  return { repetida: r?.repetida === true };
}

/**
 * Pone al día las series del servicio antes de leer (vence lo que terminó su periodo y hace nacer
 * la vuelta del periodo nuevo): la pantalla no depende de que la tarea programada haya corrido.
 * Si falla, se lee igual.
 */
export async function ponerSeriesAlDia(cliente: ClienteSupabase): Promise<void> {
  await llamar(cliente, "fn_series_al_dia").catch(() => undefined);
}

/** Las series vivas de los pacientes del censo (marcas de la ficha y del pase; tablero del jefe). */
export async function leerSeriesDelPiso(cliente: ClienteSupabase): Promise<ResumenSerie[]> {
  await ponerSeriesAlDia(cliente);
  const data = await llamar(cliente, "series_del_piso");
  return Array.isArray(data) ? (data as ResumenSerie[]) : [];
}

/** Todas las series de un paciente con su tira de vueltas, fotos y cambios (la ficha). */
export async function leerSeriesDeEstancia(
  cliente: ClienteSupabase,
  estanciaId: string,
  /** `alDia`: quien llama ya las puso al día. */
  { alDia = false }: { alDia?: boolean } = {},
): Promise<ResumenSerie[]> {
  if (!alDia) await ponerSeriesAlDia(cliente);
  const data = await llamar(cliente, "series_de_estancia", { p_estancia: estanciaId });
  return Array.isArray(data) ? (data as ResumenSerie[]) : [];
}
