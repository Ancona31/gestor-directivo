/**
 * Lecturas de «Mi servicio» de Quirófano (Q2A, 0903) con el cliente de la sesión. El servicio y la
 * unidad los pone la base (nunca vienen del cliente); jefe, suplente, médico de base y residente
 * leen; cualquier otro recibe 42501 y aquí null o [].
 *
 *  - leerTableroServicio: salas y tramos del servicio, sus cirugías (las de sala colegiada aparte),
 *    turnos, preparación, festivos, cirujanos y ausencias, en un rango de hasta 62 días.
 *  - leerColaPiso: listos para programar, con «Detenidos» y «Sin protocolo completo».
 *  - leerColaExterna: `app.cola_externa` (Q2B). Mientras no exista en la base, [].
 *  - leerMesQuirofano: por día, cuántas y cuánto queda libre.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  PacienteExternaBd,
  PacientePisoBd,
  TableroBd,
} from "@/lib/dominio/quirofano/tablero/adaptador";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export async function leerTableroServicio(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<TableroBd | null> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) return null;
  const { data, error } = await cliente
    .schema("app")
    .rpc("tablero_servicio", { p_desde: desde, p_hasta: hasta });
  return error || !data ? null : (data as unknown as TableroBd);
}

export async function leerColaPiso(cliente: ClienteSupabase): Promise<PacientePisoBd[]> {
  const { data, error } = await cliente.schema("app").rpc("cola_piso");
  return error || !Array.isArray(data) ? [] : (data as unknown as PacientePisoBd[]);
}

/** La cola de consulta externa la escribe Q2B (`app.cola_externa`); sin ella, vacía. */
export async function leerColaExterna(cliente: ClienteSupabase): Promise<PacienteExternaBd[]> {
  const rpc = cliente.schema("app").rpc as unknown as (
    f: string,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
  try {
    const { data, error } = await rpc.call(cliente.schema("app"), "cola_externa");
    return error || !Array.isArray(data) ? [] : (data as PacienteExternaBd[]);
  } catch {
    return [];
  }
}

export interface DiaMesQuirofano {
  fecha: string;
  piso: number;
  externa: number;
  tramo_min: number;
  ocupado_min: number;
  libre_min: number;
  festivo: string | null;
}

export async function leerMesQuirofano(
  cliente: ClienteSupabase,
  mes: string,
): Promise<DiaMesQuirofano[]> {
  if (!FECHA.test(mes)) return [];
  const { data, error } = await cliente.schema("app").rpc("quirofano_mes", { p_mes: mes });
  return error || !Array.isArray(data) ? [] : (data as unknown as DiaMesQuirofano[]);
}
