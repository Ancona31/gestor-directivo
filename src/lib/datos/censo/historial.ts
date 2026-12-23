/**
 * Historial de censos (0680; docs/especificacion/origen/historial-de-censos.md): la copia
 * congelada del censo que la tarea toma cada día a las 07:00 de la unidad. Solo la lee el jefe de
 * ese servicio (la RLS de `censos_diarios`); nada del pedido elige servicio ni unidad, solo la
 * fecha. La copia guarda lo que devolvieron las lecturas del censo en ese instante; aquí se arma con
 * las MISMAS reglas que el censo de hoy (`armarCenso`), con «ahora» = la hora de la toma: días de
 * estancia, horas de espera y textos quedan como eran entonces.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  altasDesdeBase,
  asignacionesPorPendiente,
  hilosDeValoracion,
  solicitudesPorPendiente,
  type CensoCrudo,
} from "@/lib/dominio/censo";
import { leerPrioritarios, prioritariosPorPendiente } from "@/lib/dominio/prioritarios";
import type { GuardiaEn } from "@/lib/datos/guardias";
import {
  esFechaDeCenso,
  leerAlmacenamiento,
  leerMesesDelArchivo,
  type Almacenamiento,
  type MesDelArchivo,
} from "@/lib/dominio/historial-censos";
import { armarCenso, type CensoDelDia } from "./lectura";
import { errorCenso } from "./errores";

/** Una copia del historial, sin su contenido (para las listas de año, mes y día). */
export interface CopiaDeCenso {
  id: string;
  /** Día de guardia (AAAA-MM-DD) del que es la copia. */
  fecha: string;
  /** Cuándo se tomó (instante). */
  tomadoEn: string;
  /** Las 07:00 de ese día en la zona de la unidad: cuándo tocaba. */
  programadoPara: string;
  zonaHoraria: string;
  servicio: string;
  pacientes: number;
}

const COLUMNAS = "id, fecha, tomado_en, programado_para, zona_horaria, servicio_nombre, pacientes";

interface FilaCopia {
  id: string;
  fecha: string;
  tomado_en: string;
  programado_para: string;
  zona_horaria: string;
  servicio_nombre: string;
  pacientes: number;
}

function copia(f: FilaCopia): CopiaDeCenso {
  return {
    id: f.id,
    fecha: f.fecha,
    tomadoEn: f.tomado_en,
    programadoPara: f.programado_para,
    zonaHoraria: f.zona_horaria,
    servicio: f.servicio_nombre,
    pacientes: f.pacientes,
  };
}

/** Todas las copias del servicio de la sesión, de la más nueva a la más vieja (sin contenido). */
export async function leerHistorialDeCensos(cliente: ClienteSupabase): Promise<CopiaDeCenso[]> {
  const { data, error } = await cliente
    .from("censos_diarios")
    .select(COLUMNAS)
    .order("fecha", { ascending: false });
  if (error) throw errorCenso(error);
  return (data ?? []).map(copia);
}

/** Las copias de un periodo (AAAA-MM-DD a AAAA-MM-DD), de la más vieja a la más nueva. */
export async function leerCopiasDelPeriodo(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<CopiaDeCenso[]> {
  if (!esFechaDeCenso(desde) || !esFechaDeCenso(hasta)) return [];
  const { data, error } = await cliente
    .from("censos_diarios")
    .select(COLUMNAS)
    .gte("fecha", desde)
    .lte("fecha", hasta)
    .order("fecha", { ascending: true });
  if (error) throw errorCenso(error);
  return (data ?? []).map(copia);
}

/** El medidor del archivo de censos del servicio de la sesión (0691); null si no es el jefe. */
export async function leerAlmacenamientoCensos(
  cliente: ClienteSupabase,
): Promise<Almacenamiento | null> {
  const { data, error } = await cliente.schema("app").rpc("almacenamiento_censos");
  if (error) throw errorCenso(error);
  return leerAlmacenamiento(data);
}

/** Cada mes del archivo con lo que ocupa y cuánto está exportado (0691). */
export async function leerMesesDeCensos(cliente: ClienteSupabase): Promise<MesDelArchivo[]> {
  const { data, error } = await cliente.schema("app").rpc("meses_de_censos");
  if (error) throw errorCenso(error);
  return leerMesesDelArchivo(data);
}

/** Una depuración del archivo (registro permanente, 0691). */
export interface Depuracion {
  id: string;
  tipo: "mes" | "anio";
  desde: string;
  hasta: string;
  copias: number;
  bytes: number;
  persona: string;
  en: string;
}

export async function leerDepuraciones(cliente: ClienteSupabase): Promise<Depuracion[]> {
  const { data, error } = await cliente
    .from("depuraciones_censos")
    .select("id, tipo, desde, hasta, copias, bytes, persona_nombre, creado_en")
    .order("creado_en", { ascending: false });
  if (error) throw errorCenso(error);
  return (data ?? []).map((d) => ({
    id: d.id,
    tipo: d.tipo === "anio" ? "anio" : "mes",
    desde: d.desde,
    hasta: d.hasta,
    copias: d.copias,
    bytes: Number(d.bytes),
    persona: d.persona_nombre,
    en: d.creado_en,
  }));
}

/**
 * Deja registrada una exportación (0691) de un día o de un mes completo, con la sesión del jefe.
 * Se llama DESPUÉS de armar el PDF o el ZIP: es lo que luego permite depurar ese periodo.
 * `tomadoHasta`: la hora de toma de la copia más nueva que entró en el archivo (cubre las que ya
 * existían; una tomada mientras se armaba no cuenta).
 */
export async function registrarExportacionCensos(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
  tomadoHasta: string,
): Promise<{ id: string; copias: number }> {
  const { data, error } = await cliente.schema("app").rpc("fn_registrar_exportacion_censos", {
    p_desde: desde,
    p_hasta: hasta,
    p_tomado_hasta: tomadoHasta,
  });
  if (error) throw errorCenso(error);
  const r = (data ?? {}) as { id?: string; copias?: number };
  return { id: String(r.id ?? ""), copias: Number(r.copias ?? 0) };
}

/** La copia de un día, armada como el censo de entonces; null si ese día no tiene copia. */
export interface CensoCongelado {
  copia: CopiaDeCenso;
  censo: CensoDelDia;
  guardia: GuardiaEn | null;
}

export async function leerCensoCongelado(
  cliente: ClienteSupabase,
  fecha: string,
): Promise<CensoCongelado | null> {
  if (!esFechaDeCenso(fecha)) return null;
  const { data, error } = await cliente
    .from("censos_diarios")
    .select(`${COLUMNAS}, forma, contenido`)
    .eq("fecha", fecha)
    .maybeSingle();
  if (error) throw errorCenso(error);
  if (!data) return null;
  const c = copia(data);
  return { copia: c, ...armarCensoCongelado(data.contenido, c.tomadoEn) };
}

/**
 * Deja la consulta de una copia en la bitácora de lecturas (quién, cuándo, desde dónde), como el
 * impreso. Nunca falla: si la base no la registra, la consulta sigue.
 */
export function registrarLecturaDeCopia(
  cliente: ClienteSupabase,
  copiaId: string,
): PromiseLike<void> {
  return cliente
    .schema("app")
    .rpc("registrar_lectura", {
      objeto_tipo: "censo_historico",
      objeto_id: copiaId,
      accion: "ver",
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

type Contenido = {
  censo?: CensoCrudo;
  asignaciones?: unknown;
  solicitudes?: unknown;
  prioritarios?: unknown;
  hilos?: unknown;
  altas?: unknown;
  guardia?: unknown;
};

/**
 * Del contenido guardado (forma 1, 0680) al censo de ese momento. Puro: las mismas piezas que
 * `leerCensoDelDia` con lo que entonces devolvió cada lectura, y «ahora» = la hora de la toma. El
 * papel lo leen todos: ni «Para ti» ni el «visto» de quien asignó (como `sinParaMi`).
 */
export function armarCensoCongelado(
  contenido: unknown,
  tomadoEn: string,
): { censo: CensoDelDia; guardia: GuardiaEn | null } {
  const c = (contenido ?? {}) as Contenido;
  if (!c.censo || typeof c.censo !== "object") throw new Error("Copia del censo sin contenido");
  const asignaciones = asignacionesPorPendiente(c.asignaciones ?? []);
  for (const a of asignaciones.values()) {
    a.paraMi = false;
    a.porMi = false;
  }
  const censo = armarCenso(
    { ...c.censo, pacientes: c.censo.pacientes ?? [] },
    new Date(tomadoEn),
    asignaciones,
    prioritariosPorPendiente(leerPrioritarios(c.prioritarios)),
    solicitudesPorPendiente(c.solicitudes ?? []),
    hilosDeValoracion(c.hilos ?? {}),
    altasDesdeBase(c.altas ?? []),
  );
  const g = c.guardia as Omit<GuardiaEn, "entrega"> | null | undefined;
  const guardia = g && typeof g === "object" && g.configurada ? { ...g, entrega: null } : null;
  return { censo, guardia };
}
