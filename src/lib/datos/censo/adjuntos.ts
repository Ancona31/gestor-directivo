/**
 * Adjuntos del paciente: lecturas y datos (ronda 3, 0077–0078). La subida, la confirmación,
 * la URL firmada de lectura y "compartido" van por el servidor de la app
 * (src/lib/servidor/adjuntos.ts); la anulación es la del módulo de archivos (solo el jefe, con
 * motivo: `anularArchivo`). Con el cliente de la sesión: la RLS decide (otro servicio y
 * quirófano no ven nada; los anulados, solo el jefe).
 */
import type { Database } from "@/tipos/bd";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  Adjunto,
  FotosDePendiente,
  HistorialPendientes,
  ModalidadEstudio,
} from "@/lib/dominio/censo";
import type { EvolucionDeFotos } from "@/lib/dominio/evolucion-fotos";
import { errorCenso } from "./errores";

export type FilaAdjunto = Database["public"]["Tables"]["adjuntos"]["Row"];

async function rpc<T>(
  cliente: ClienteSupabase,
  nombre: string,
  args: Record<string, unknown>,
): Promise<T> {
  const llamar = cliente.schema("app").rpc as unknown as (
    n: string,
    a: unknown,
  ) => PromiseLike<{
    data: unknown;
    error: { code?: string; message: string; hint?: string; details?: string } | null;
  }>;
  const { data, error } = await llamar.call(cliente.schema("app"), nombre, args);
  if (error) throw errorCenso(error);
  return data as T;
}

const sinVacios = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));

/** Ficha: estudios y documentos confirmados de la estancia (fecha más reciente primero). */
export async function leerAdjuntos(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<Adjunto[]> {
  return rpc(cliente, "adjuntos_de_estancia", { p_estancia: estanciaId });
}

/**
 * Lugar fijo de las fotos de pendientes (0135): VPO, VPA, ECG, tele y Rx de control del
 * internamiento, abiertos y resueltos, cada uno con sus fotos confirmadas.
 */
export async function leerFotosDePendientes(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<FotosDePendiente[]> {
  return rpc(cliente, "fotos_de_pendientes", { p_estancia: estanciaId });
}

/**
 * Historial de pendientes de la ficha (0136): el protocolo prequirúrgico en cualquier estado y
 * los demás pendientes ya cerrados, con fecha, quién y sus fotos. Nada se borra: es una lectura.
 */
export async function leerHistorialPendientes(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<HistorialPendientes> {
  return rpc(cliente, "historial_pendientes", { p_estancia: estanciaId });
}

/**
 * Evolución de las fotos (0660, f1): las series con foto del paciente, cada vuelta con su día de
 * guardia («Día N») y sus fotos, los días sin foto incluidos; con «hoy» y la zona de la unidad.
 */
export async function leerEvolucionDeFotos(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<EvolucionDeFotos> {
  return rpc(cliente, "evolucion_de_fotos", { p_estancia: estanciaId });
}

/**
 * Desde cuándo cuenta «Desde el último pase» de un paciente (0630, t1): el primer visto del día de
 * guardia anterior más reciente en que CUALQUIERA del servicio lo marcó, o desde ayer a las 07:00.
 * La base toma el servicio de la sesión; el instante es el del servidor. null sin sesión del piso.
 */
export async function leerUltimoPase(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<{ desde: string; de_pase: boolean; dia: string | null; por: string | null } | null> {
  return rpc(cliente, "ultimo_pase_de", {
    p_estancia: estanciaId,
    p_ahora: new Date().toISOString(),
  });
}

/** Solo el jefe: archivos y MB por internamiento de su servicio (0660; 1–500 y 1–2000). */
export async function configurarCuotaAdjuntos(
  cliente: ClienteSupabase,
  archivos: number,
  mb: number,
): Promise<{ archivos: number; mb: number }> {
  return rpc(cliente, "fn_configurar_cuota_adjuntos", { p_archivos: archivos, p_mb: mb });
}

/** Historial del paciente: sus adjuntos de todos los internamientos en el servicio. */
export async function leerAdjuntosDelPaciente(
  cliente: ClienteSupabase,
  pacienteId: string,
): Promise<Adjunto[]> {
  return rpc(cliente, "adjuntos_de_paciente", { p_paciente: pacienteId });
}

/**
 * Corrige los datos de un adjunto (no su contenido). Se mandan todos: estudio con su
 * modalidad y descripción; documento con su título.
 */
export async function editarAdjunto(
  cliente: ClienteSupabase,
  adjuntoId: string,
  datos: {
    modalidad?: ModalidadEstudio;
    descripcion?: string | null;
    titulo?: string;
    fecha?: string;
  },
  versionLeida?: number,
): Promise<FilaAdjunto> {
  return rpc(
    cliente,
    "fn_editar_adjunto",
    sinVacios({
      p_adjunto: adjuntoId,
      p_modalidad: datos.modalidad,
      p_descripcion: datos.descripcion,
      p_titulo: datos.titulo,
      p_fecha: datos.fecha,
      p_version_leida: versionLeida,
    }),
  );
}

/** Solo el jefe, con motivo (módulo de archivos): el adjunto deja de verse para el personal. */
export async function anularArchivo(
  cliente: ClienteSupabase,
  archivoId: string,
  motivo: string,
): Promise<Database["public"]["Tables"]["archivos"]["Row"]> {
  return rpc(cliente, "fn_anular_archivo", { p_archivo: archivoId, p_motivo: motivo });
}
