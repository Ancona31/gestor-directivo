/**
 * Lecturas de la solicitud de consulta externa (0890), con el cliente de la sesión. El servicio y
 * la unidad los pone la base (nunca el cliente); además se filtra por el servicio aunque la RLS ya
 * lo haga.
 *
 *  - leerVigenciasExterna()          vigencias del servicio, si quien mira las puede cambiar, hoy
 *                                    en la unidad y la versión de la configuración.
 *  - leerColaExterna()               `app.cola_externa()`: la pestaña «Consulta externa» (Q2A la
 *                                    pasa a `PacienteCola` con `pacienteDeColaExterna`).
 *  - leerArchivosDeSolicitud(id)     archivos confirmados de una solicitud (por punto).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { FilaColaExterna } from "@/lib/dominio/quirofano/solicitud-externa";
import { VIGENCIAS_DE_FABRICA, type PuntoProtocolo } from "@/lib/dominio/quirofano/vigencias";
import type { VigenciasMeses } from "@/lib/dominio/quirofano/vigencias";

export interface VigenciasDelServicio {
  vigencias: VigenciasMeses;
  /** Semáforo de espera en días hábiles. */
  espera: number;
  /** Días para «prolongada» (más de esto). */
  prolongada: number;
  puedeEditar: boolean;
  /** Hoy en la zona de la unidad («AAAA-MM-DD»). */
  hoy: string;
  /** Zona horaria de la unidad (para mostrar horas). */
  zona: string;
  version: number | null;
}

function entero(v: unknown, defecto: number): number {
  return typeof v === "number" && Number.isInteger(v) ? v : defecto;
}

export async function leerVigenciasExterna(
  cliente: ClienteSupabase,
): Promise<VigenciasDelServicio> {
  const { data, error } = await cliente.schema("app").rpc("vigencias_externa");
  if (error || !data || typeof data !== "object")
    throw new Error("No se pudieron leer las vigencias.");
  const v = data as Record<string, unknown>;
  return {
    vigencias: {
      vpo: entero(v.vpo, VIGENCIAS_DE_FABRICA.vpo),
      vpa: entero(v.vpa, VIGENCIAS_DE_FABRICA.vpa),
      laboratorios: entero(v.laboratorios, VIGENCIAS_DE_FABRICA.laboratorios),
    },
    espera: entero(v.espera, 20),
    prolongada: entero(v.prolongada, 100),
    puedeEditar: v.puede_editar === true,
    hoy: typeof v.hoy === "string" ? v.hoy : "",
    zona: typeof v.zona === "string" ? v.zona : "",
    version: typeof v.version === "number" ? v.version : null,
  };
}

export async function leerColaExterna(cliente: ClienteSupabase): Promise<FilaColaExterna[]> {
  const { data, error } = await cliente.schema("app").rpc("cola_externa");
  if (error) throw new Error("No se pudo leer la cola de consulta externa.");
  return (data ?? []) as FilaColaExterna[];
}

export interface ArchivoDeSolicitud {
  archivoId: string;
  punto: PuntoProtocolo;
  bytes: number;
  subidoEn: string;
  anulado: boolean;
  /** La fecha que tenía el estudio cuando se subió (1416). */
  fecha: string;
  /** Es de un estudio que ya se actualizó. */
  anterior: boolean;
}

export async function leerArchivosDeSolicitud(
  cliente: ClienteSupabase,
  solicitudId: string,
): Promise<ArchivoDeSolicitud[]> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("archivos_de_solicitud_externa", { p_solicitud: solicitudId });
  if (error) throw new Error("No se pudieron leer los archivos.");
  return (data ?? []).map((a) => ({
    archivoId: a.archivo_id,
    punto: a.punto as PuntoProtocolo,
    bytes: a.bytes,
    subidoEn: a.subido_en,
    anulado: a.anulado,
    fecha: a.fecha,
    anterior: a.anterior,
  }));
}
