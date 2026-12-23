/**
 * Lecturas del cierre, la suspensión y «Sin cierre registrado» (Q3B, 0941) con el cliente de la
 * sesión. El servicio y la unidad los pone la base (nunca el cliente); jefe, suplente, médico de base
 * y residente leen; cualquier otro (o un id ajeno) da error y aquí null o [].
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Herida } from "@/lib/dominio/quirofano/cierre";
import type { SuspendidaBd } from "@/lib/dominio/quirofano/tablero/adaptador";
import type { EstadoMaterial } from "@/lib/dominio/quirofano/tipos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SuspensionBd {
  id: string;
  tipo: "suspendida" | "cancelada";
  grupo: string | null;
  causa: string;
  causa_texto: string;
  detalle: string | null;
  que_falta: string | null;
  en: string;
  via: "qr" | "mano";
  resuelta: boolean;
  por: string | null;
}

export interface CierreBd {
  cirugia_id: string;
  version: number;
  estado: "en_cola" | "programada" | "realizada" | "suspendida" | "cancelada";
  origen: "piso" | "externa" | "urgencia";
  zona: string;
  hoy: string;
  /** El instante de la base al leer (las horas de una urgencia sin programación arrancan de aquí). */
  ahora: string;
  paciente: string;
  edad: number | null;
  cama: string | null;
  /** 0964: internado (estancia viva): el cierre pregunta «¿Cómo sale?». */
  internado?: boolean;
  sala: string | null;
  fecha: string | null;
  inicio: string | null;
  fin: string | null;
  diagnostico: string;
  diagnostico_cie10: string;
  procedimiento: string;
  procedimiento_cie9: string;
  cirujano_id: string | null;
  cirujanos: { id: string; nombre: string }[];
  mayor: boolean;
  material: {
    clave: string | null;
    descripcion: string;
    cantidad: number;
    estado: EstadoMaterial;
  }[];
  cerrable: boolean;
  suspendible: boolean;
  sin_cierre: boolean;
  tope: string | null;
  cierre: {
    fue_la_planeada: boolean | null;
    procedimiento_realizado: string | null;
    procedimiento_realizado_cie9: string | null;
    complicaciones: boolean | null;
    complicaciones_texto: string | null;
    sangrado_ml: number | null;
    entrada: string | null;
    salida: string | null;
    herida: Herida | null;
    mayor: boolean | null;
    via: "qr" | "mano" | null;
    tardio: boolean;
    en: string | null;
    por: string | null;
    /** 0964: cómo salió (la salida del operado de la cirugía). */
    sale?: { salida: "alta" | "prealta" | "en_evolucion"; motivo: string | null } | null;
    material: { clave: string | null; descripcion: string; cantidad: number }[];
  } | null;
  suspension: SuspensionBd | null;
}

export async function leerCierre(
  cliente: ClienteSupabase,
  cirugiaId: string,
): Promise<CierreBd | null> {
  if (!UUID.test(cirugiaId)) return null;
  const { data, error } = await cliente
    .schema("app")
    .rpc("cierre_de_cirugia", { p_cirugia: cirugiaId });
  return error || !data ? null : (data as unknown as CierreBd);
}

/** Un renglón de la pestaña «Suspendidas» (`app.cola_suspendidas`): la forma la define el adaptador. */
export type { SuspendidaBd };

export async function leerColaSuspendidas(cliente: ClienteSupabase): Promise<SuspendidaBd[]> {
  const { data, error } = await cliente.schema("app").rpc("cola_suspendidas");
  return error || !Array.isArray(data) ? [] : (data as unknown as SuspendidaBd[]);
}

/** «Sin cierre registrado» (`app.sin_cierre_registrado`): la lista del jefe. */
export interface SinCierreBd {
  cirugia_id: string;
  origen: "piso" | "externa" | "urgencia";
  paciente: string;
  procedimiento: string;
  sala: string | null;
  fecha: string | null;
  inicio: string;
  fin: string | null;
  tope: string;
}

export async function leerSinCierre(cliente: ClienteSupabase): Promise<SinCierreBd[]> {
  const { data, error } = await cliente.schema("app").rpc("sin_cierre_registrado");
  return error || !Array.isArray(data) ? [] : (data as unknown as SinCierreBd[]);
}

/**
 * Cirugías ya cerradas de un internado (estancia viva) sin salida del operado: las que se cerraron
 * antes de que el cierre preguntara «¿Cómo sale?» (0964). En el tablero llevan «Falta decir cómo
 * sale». Recibe las realizadas que se ven (`cirugia_id` y `estancia_id`); devuelve sus `cirugia_id`.
 * RLS deja ver solo las del servicio de la sesión; si algo falla, ninguna.
 */
export async function leerSinComoSale(
  cliente: ClienteSupabase,
  realizadas: readonly { cirugia_id: string; estancia_id: string | null }[],
): Promise<Set<string>> {
  const conEstancia = realizadas.filter(
    (c): c is { cirugia_id: string; estancia_id: string } =>
      UUID.test(c.cirugia_id) && !!c.estancia_id && UUID.test(c.estancia_id),
  );
  if (!conEstancia.length) return new Set();
  const [vivas, salidas] = await Promise.all([
    cliente
      .from("estancias")
      .select("id")
      .in("id", [...new Set(conEstancia.map((c) => c.estancia_id))])
      .is("egreso_en", null)
      .is("invalidada_en", null),
    cliente
      .from("salidas_operado")
      .select("cirugia_id")
      .in(
        "cirugia_id",
        conEstancia.map((c) => c.cirugia_id),
      ),
  ]);
  if (vivas.error || salidas.error) return new Set();
  const viva = new Set((vivas.data ?? []).map((x) => x.id));
  const conSalida = new Set((salidas.data ?? []).map((x) => x.cirugia_id));
  return new Set(
    conEstancia
      .filter((c) => viva.has(c.estancia_id) && !conSalida.has(c.cirugia_id))
      .map((c) => c.cirugia_id),
  );
}
