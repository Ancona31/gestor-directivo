/**
 * Lo que la pantalla «Mi servicio» necesita de una vez (lo que hoy junta `quirofano/page.tsx`): la
 * semana (o el mes), la cola, la huella del tiempo real, urgencias de la guardia, «sin cierre», «sin
 * código», hojas quirúrgicas impresas y «falta decir cómo sale». Recibe el
 * cliente (patrón MCP); quién ve qué lo decide la base.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { diaSemana, inicioDeMes, lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import type {
  CirugiaMs,
  ColaMs,
  DiaMesMs,
  LecturaMiServicio,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { leerFaltaMaterialUsado, type FaltaMaterialUsado } from "@/lib/datos/material/usado";
import { leerSinCierre, leerSinComoSale, leerSinIngresar } from "../cierre";
import { leerCirugiasSinCodigo } from "../programar";
import { leerUrgenciasDeLaGuardia, type UrgenciasDeLaGuardia } from "../urgencias";
import { esFecha } from "../mesa/comun";
import {
  COLA_VACIA,
  leerColaMiServicio,
  leerMiServicioMes,
  leerMiServicioSemana,
} from "./lecturas";

export type VistaMs = "dia" | "semana" | "mes";

export interface CargaMiServicio {
  /** null: el servicio aún no tiene quirófano (o la sesión no lo ve). */
  lectura: LecturaMiServicio | null;
  cola: ColaMs;
  mes?: DiaMesMs[];
  vista: VistaMs;
  /** El día que se abre (Día) o del que sale la semana / el mes. */
  dia: string;
  hoy: string;
  zona: string;
  huella: string | null;
  urgencias: UrgenciasDeLaGuardia | null;
  sinCierre: Awaited<ReturnType<typeof leerSinCierre>>;
  sinCodigo: Awaited<ReturnType<typeof leerCirugiasSinCodigo>>;
  /** Cerradas a las que les falta el material usado (1288). */
  faltaUsado: FaltaMaterialUsado[];
  /** Los médicos del servicio que pueden operar (para cambiar el cirujano en la ficha). */
  cirujanos: { id: string; nombre: string }[];
  /** cirugia_id de las que ya tienen su hoja quirúrgica impresa. */
  hojasImpresas: string[];
  /** cirugia_id de las operadas de un internado sin «¿Cómo sale?». */
  sinComoSale: string[];
  /** Operadas de consulta externa cuyo ingreso no se pudo crear (1261). */
  sinIngresar: string[];
}

/** «Sin cierre», «sin código» y «falta material usado» (las pastillas de la barra). */
export type AvisosMs = Pick<CargaMiServicio, "sinCierre" | "sinCodigo" | "faltaUsado">;

/**
 * Los pendientes de la barra. «Sin cierre» y «sin código», solo para quien programa; el material usado
 * lo completa cualquiera del servicio.
 */
export async function leerAvisosMs(cliente: ClienteSupabase, programa = true): Promise<AvisosMs> {
  const [sinCierre, sinCodigo, falta] = await Promise.all([
    programa ? leerSinCierre(cliente).catch(() => []) : [],
    programa ? leerCirugiasSinCodigo(cliente).catch(() => []) : [],
    leerFaltaMaterialUsado(cliente).catch(() => null),
  ]);
  return { sinCierre, sinCodigo, faltaUsado: falta?.resultado.ok ? falta.resultado.valor : [] };
}

const VISTAS: readonly VistaMs[] = ["dia", "semana", "mes"];

/** Todas las cirugías del servicio en la lectura (lo prestado a otro no; turnos, no realizadas y fuera de turno). */
export function cirugiasDeLectura(l: LecturaMiServicio): CirugiaMs[] {
  return [
    ...l.turnos.flatMap((t) => [
      ...t.espacios
        .filter((e) => !e.prestamo)
        .map((e) => e.cirugia)
        .filter((c): c is CirugiaMs => !!c),
      ...t.noRealizadas,
    ]),
    ...l.fueraDeTurno,
  ];
}

export async function cargarMiServicio(
  cliente: ClienteSupabase,
  d: { vista?: string | null; fecha?: string | null },
): Promise<CargaMiServicio> {
  const vista: VistaMs = (VISTAS as readonly string[]).includes(d?.vista ?? "")
    ? (d.vista as VistaMs)
    : "semana";
  // «Hoy» de la unidad lo da la base (una lectura corta).
  const { data: corta } = await cliente
    .schema("app")
    .rpc("tablero_servicio", { p_desde: "2000-01-01", p_hasta: "2000-01-01" });
  const hoy = (corta as { hoy?: string } | null)?.hoy ?? null;
  const cirujanos = (corta as { cirujanos?: CargaMiServicio["cirujanos"] } | null)?.cirujanos ?? [];
  const zona = (corta as { zona?: string } | null)?.zona ?? "";
  const urgencias = await leerUrgenciasDeLaGuardia(cliente).catch(() => null);
  const vacia = (dia: string): CargaMiServicio => ({
    lectura: null,
    cola: COLA_VACIA,
    vista,
    dia,
    hoy: hoy ?? dia,
    zona,
    huella: null,
    urgencias,
    sinCierre: [],
    sinCodigo: [],
    faltaUsado: [],
    cirujanos,
    hojasImpresas: [],
    sinComoSale: [],
    sinIngresar: [],
  });
  if (!hoy) return vacia(d?.fecha && esFecha(d.fecha) ? d.fecha : "");
  // Abre en la semana de hoy; el domingo, en la siguiente (como hoy).
  const dia =
    d?.fecha && esFecha(d.fecha) ? d.fecha : diaSemana(hoy) === 0 ? sumarDias(hoy, 1) : hoy;
  const lunes = lunesDe(dia);
  const desde = vista === "mes" ? [lunes, inicioDeMes(dia)].sort()[0] : lunes;
  const hasta = vista === "mes" ? sumarDias(inicioDeMes(dia), 41) : sumarDias(lunes, 6);
  // La huella ANTES que los datos (un cambio en medio, a lo más, pide una lectura de más).
  const { data: huella } = await cliente
    .schema("app")
    .rpc("quirofano_version", { p_desde: desde, p_hasta: hasta });
  const [lectura, cola, mes] = await Promise.all([
    leerMiServicioSemana(cliente, { lunes }),
    leerColaMiServicio(cliente),
    vista === "mes" ? leerMiServicioMes(cliente, { mes: dia }) : Promise.resolve(undefined),
  ]);
  // Sin quirófano estrenado (el servicio aún no está en el hospital) no hay tablero que mostrar.
  if (!lectura || !lectura.servicio) return vacia(dia);
  const avisos = await leerAvisosMs(cliente, lectura.puedeProgramar);
  const cirugias = cirugiasDeLectura(lectura);
  const operadas = cirugias
    .filter((c) => c.estadoChip === "operada")
    .map((c) => ({
      cirugia_id: c.cirugiaId,
      estancia_id: c.ref.tipo === "estancia" ? c.ref.id : null,
    }));
  const [sinComoSale, sinIngresar] = await Promise.all([
    leerSinComoSale(cliente, operadas).catch(() => new Set<string>()),
    leerSinIngresar(cliente, operadas).catch(() => new Set<string>()),
  ]);
  return {
    lectura,
    cola,
    ...(mes ? { mes } : {}),
    vista,
    dia,
    hoy,
    zona: lectura.zona || zona,
    huella: typeof huella === "string" ? huella : null,
    urgencias,
    ...avisos,
    cirujanos,
    hojasImpresas: cirugias.filter((c) => c.hojaImpresa).map((c) => c.cirugiaId),
    sinComoSale: [...sinComoSale],
    sinIngresar: [...sinIngresar],
  };
}
