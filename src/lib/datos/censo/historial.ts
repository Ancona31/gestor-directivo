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
import { esFechaDeCenso } from "@/lib/dominio/historial-censos";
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
