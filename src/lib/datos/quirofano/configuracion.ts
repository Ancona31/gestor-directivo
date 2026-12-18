/**
 * Lecturas del hospital de Quirófano (Q1, 0862) con el cliente de la sesión. La unidad la pone la
 * base (app.unidad_quirofano()); nunca viene del cliente. Leen jefe, suplente, médico de base,
 * residente, colegiada y moderador; proveedor y kiosko reciben error (42501).
 *
 *  - leerConfiguracionQuirofano: todo lo del hospital (turnos, preparación, servicios, salas con su
 *    semana tipo y lista, excepciones de hoy en adelante, y si quien mira configura o estrena).
 *  - leerTramos: de quién es cada tramo (sala × día × turno) en un rango de hasta 62 días.
 *  - leerDuenoDelTramo: lo mismo para un tramo.
 *  - leerUsoServicioHospital / leerCirugiasFuturasEnSala: para avisar antes de quitar (solo quien
 *    configura).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import type { HorarioTurno, TurnoQuirurgico } from "@/lib/dominio/quirofano/tiempo";
import { turnosDeLaBase, type TurnoBd } from "@/lib/dominio/quirofano/turnos";
import {
  excepcionDeLaBase,
  salaDeLaBase,
  type DuenoTramo,
  type ExcepcionBd,
  type ExcepcionSala,
  type SalaBd,
  type SalaConfig,
  type Tramo,
} from "@/lib/dominio/quirofano/tramos";
import {
  servicioDeLaBase,
  type ServicioHospital,
  type ServicioHospitalBd,
} from "@/lib/dominio/quirofano/servicios-hospital";
import type { AsignacionTramo } from "@/lib/dominio/quirofano/tipos";

export interface ConfiguracionQuirofano {
  /** Ya hay quirófano sembrado en la unidad (si no, turnos y preparación son los de fábrica). */
  estrenado: boolean;
  /** Jefe o suplente del servicio anfitrión. */
  puedeConfigurar: boolean;
  /** Jefe titular de una unidad sin anfitrión: puede estrenar (estrenarQuirofanoAccion). */
  puedeEstrenar: boolean;
  /** Hoy en la zona de la unidad. */
  hoy: string;
  /** Versión de turnos y preparación (para fn_guardar_turnos). */
  version: number;
  preparacionMin: number;
  turnos: HorarioTurno[];
  /** El servicio del hospital de quien mira (null: colegiada, moderador sin servicio). */
  servicioPropio: string | null;
  servicios: ServicioHospital[];
  salas: SalaConfig[];
  excepciones: ExcepcionSala[];
}

interface ConfiguracionBd {
  estrenado: boolean;
  puede_configurar: boolean;
  puede_estrenar: boolean;
  hoy: string;
  version: number;
  preparacion_min: number;
  turnos: TurnoBd[];
  servicio_propio: string | null;
  servicios: ServicioHospitalBd[];
  salas: SalaBd[];
  excepciones: ExcepcionBd[];
}

/** Convierte el jsonb de `app.configuracion_quirofano()`. */
export function configuracionDeLaBase(c: ConfiguracionBd): ConfiguracionQuirofano {
  return {
    estrenado: c.estrenado,
    puedeConfigurar: c.puede_configurar,
    puedeEstrenar: c.puede_estrenar,
    hoy: c.hoy,
    version: c.version,
    preparacionMin: c.preparacion_min,
    turnos: turnosDeLaBase(c.turnos),
    servicioPropio: c.servicio_propio,
    servicios: (c.servicios ?? []).map(servicioDeLaBase),
    salas: (c.salas ?? []).map(salaDeLaBase),
    excepciones: (c.excepciones ?? []).map(excepcionDeLaBase),
  };
}

export async function leerConfiguracionQuirofano(
  cliente: ClienteSupabase,
): Promise<ConfiguracionQuirofano | null> {
  const { data, error } = await cliente.schema("app").rpc("configuracion_quirofano");
  if (error) {
    if (codigoDeSqlstate(error.code) === "sin_permiso") return null;
    throw new Error("No se pudo leer la configuración del quirófano.");
  }
  return configuracionDeLaBase(data as unknown as ConfiguracionBd);
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export async function leerTramos(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<Tramo[]> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) throw new Error("Fechas no válidas.");
  const { data, error } = await cliente
    .schema("app")
    .rpc("tramos_quirofano", { p_desde: desde, p_hasta: hasta });
  if (error) throw new Error("No se pudo leer el reparto de las salas.");
  return (data ?? []).map((t) => ({
    salaId: t.sala_id,
    fecha: t.fecha,
    turno: t.turno,
    asignacion: t.asignacion,
    servicioHospitalId: t.servicio_hospital_id ?? null,
    ofrecido: t.ofrecido,
    excepcionId: t.excepcion_id ?? null,
  }));
}

export async function leerDuenoDelTramo(
  cliente: ClienteSupabase,
  salaId: string,
  fecha: string,
  turno: TurnoQuirurgico,
): Promise<Omit<DuenoTramo, "excepcionId"> | null> {
  if (!FECHA.test(fecha)) throw new Error("Fecha no válida.");
  const { data, error } = await cliente
    .schema("app")
    .rpc("dueno_del_tramo", { p_sala: salaId, p_fecha: fecha, p_turno: turno });
  if (error) {
    if (codigoDeSqlstate(error.code) === "no_encontrado") return null;
    throw new Error("No se pudo leer el dueño del tramo.");
  }
  const d = (data ?? [])[0];
  return d
    ? {
        asignacion: d.asignacion as AsignacionTramo,
        servicioHospitalId: d.servicio_hospital_id ?? null,
        ofrecido: d.ofrecido,
      }
    : null;
}

export interface UsoServicioHospital {
  /** Salas donde es fijo, tiene casillas, está en la lista o tiene excepciones de hoy en adelante. */
  salas: string[];
  /** Cirugías programadas a futuro. */
  cirugias: number;
  /** Personas de la colegiada de ese servicio. */
  personas: number;
  sePuedeQuitar: boolean;
  /** «Oftalmología está en la Sala 2 y tiene 1 cirugía programada; primero cámbialo». */
  porque: string | null;
}

export async function leerUsoServicioHospital(
  cliente: ClienteSupabase,
  servicioId: string,
): Promise<UsoServicioHospital | null> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("uso_servicio_hospital", { p_servicio: servicioId });
  if (error) {
    const codigo = codigoDeSqlstate(error.code);
    if (codigo === "no_encontrado" || codigo === "sin_permiso") return null;
    throw new Error("No se pudo revisar el servicio.");
  }
  const u = data as unknown as {
    salas: string[];
    cirugias: number;
    personas: number;
    se_puede_quitar: boolean;
    porque: string | null;
  };
  return {
    salas: u.salas ?? [],
    cirugias: u.cirugias,
    personas: u.personas,
    sePuedeQuitar: u.se_puede_quitar,
    porque: u.porque,
  };
}

export async function leerCirugiasFuturasEnSala(
  cliente: ClienteSupabase,
  salaId: string,
): Promise<number | null> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("cirugias_futuras_en_sala", { p_sala: salaId });
  if (error) {
    const codigo = codigoDeSqlstate(error.code);
    if (codigo === "no_encontrado" || codigo === "sin_permiso") return null;
    throw new Error("No se pudo revisar la sala.");
  }
  return data ?? 0;
}
