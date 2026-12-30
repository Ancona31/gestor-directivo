/**
 * Lecturas del cierre, la suspensión y «Sin cierre registrado» (Q3B, 0941) con el cliente de la
 * sesión. El servicio y la unidad los pone la base (nunca el cliente); jefe, suplente, médico de base
 * y residente leen; cualquier otro (o un id ajeno) da error y aquí null o [].
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { CirujanoParaElegir } from "@/lib/dominio/quirofano/cirujanos";
import {
  SIN_INGRESAR,
  type ComoSeQueda,
  type Destino,
  type Herida,
  type ResultadoIngreso,
} from "@/lib/dominio/quirofano/cierre";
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
  /** 1525: no se reprogramó; se operó de urgencia ese día. */
  operada_el: string | null;
  /** Su paciente egresó: dejó de esperar fecha (1424). */
  salio_en: string | null;
  por: string | null;
}

/** 1263: consulta externa, a dónde va y cómo quedó su ingreso a Piso. */
export interface ExternaBd {
  /** Por cerrar: ya está internado aquí (se liga) o en otro servicio (no se crea otro ingreso). */
  situacion: "aqui" | "otro_servicio" | null;
  ruta: "con_ingreso" | "ambulatoria" | null;
  /** Lo de la solicitud; null si pasó el tope del cierre y hay que preguntarlo. */
  sugerido: "interna" | "casa" | null;
  destino: Destino | null;
  resultado: ResultadoIngreso | null;
  como: ComoSeQueda | null;
  defuncion_en: string | null;
  falta_ingresar: boolean;
  /** El jefe retiró su ingreso por error en Piso. */
  retirado: boolean;
  /** El complemento que no sirve para ingresar (muy largo o vacío): se corrige a mano. */
  complemento: string | null;
  desde: string | null;
  tratante: string | null;
  faltan: string[];
  /** Piso ya le puso cama o datos: no se retira desde aquí. */
  tocado: "cama" | "datos" | null;
  puede_retirar: boolean;
}

/** 1525: la suspendida que se cerró sola al operarla de urgencia, para el aviso y su «Deshacer». */
export interface SuspendidaOperadaBd {
  cirugia_id: string;
  /** El día en que se suspendió. */
  fecha: string;
  /** El material que se canceló con ella. */
  material: string | null;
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
  cirujanos: CirujanoParaElegir[];
  mayor: boolean;
  material: {
    clave: string | null;
    descripcion: string;
    cantidad: number;
    estado: EstadoMaterial;
  }[];
  estancia_id: string | null;
  externa: ExternaBd | null;
  suspendida_operada: SuspendidaOperadaBd | null;
  /** Jefe o suplente, con la cirugía cerrada. */
  puede_anular: boolean;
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

/** Operadas de consulta externa cuyo ingreso no se pudo crear («Falta ingresarlo», 1261). */
export async function leerSinIngresar(
  cliente: ClienteSupabase,
  realizadas: readonly { cirugia_id: string }[],
): Promise<Set<string>> {
  const ids = realizadas.map((c) => c.cirugia_id).filter((id) => UUID.test(id));
  if (!ids.length) return new Set();
  const { data, error } = await cliente
    .from("cirugias")
    .select("id")
    .in("id", ids)
    .is("estancia_id", null)
    .in("ingreso_resultado", [...SIN_INGRESAR]);
  return error ? new Set() : new Set((data ?? []).map((x) => x.id));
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
      .select("cirugia_id, estancia_id")
      .in(
        "cirugia_id",
        conEstancia.map((c) => c.cirugia_id),
      ),
  ]);
  if (vivas.error || salidas.error) return new Set();
  const viva = new Set((vivas.data ?? []).map((x) => x.id));
  // Solo la de ese internamiento, como `fn_como_sale`: la de un ingreso retirado no cuenta.
  const conSalida = new Set((salidas.data ?? []).map((x) => `${x.cirugia_id} ${x.estancia_id}`));
  return new Set(
    conEstancia
      .filter((c) => viva.has(c.estancia_id) && !conSalida.has(`${c.cirugia_id} ${c.estancia_id}`))
      .map((c) => c.cirugia_id),
  );
}
