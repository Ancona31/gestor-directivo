/**
 * Lecturas de la solicitud de consulta externa (0890), con el cliente de la sesión. El servicio y
 * la unidad los pone la base (nunca el cliente); además se filtra por el servicio aunque la RLS ya
 * lo haga.
 *
 *  - leerVigenciasExterna()          vigencias del servicio, si quien mira las puede cambiar, hoy
 *                                    en la unidad y la versión de la configuración.
 *  - leerColaExterna()               `app.cola_externa()`: la pestaña «Consulta externa» (Q2A la
 *                                    pasa a `PacienteCola` con `pacienteDeColaExterna`).
 *  - leerMisSolicitudes()            `app.mis_solicitudes()`: las que mandó quien mira, con su
 *                                    retiro (0891) si se sacó de la cola.
 *  - leerArchivosDeSolicitud(id)     archivos confirmados de una solicitud (por punto).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  EstadoSolicitud,
  FilaColaExterna,
  RetiroSolicitud,
} from "@/lib/dominio/quirofano/solicitud-externa";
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

export interface MiSolicitud {
  solicitudId: string;
  cirugiaId: string;
  paciente: string;
  edad: number;
  nss: string;
  agregado: string;
  diagnostico: string;
  procedimiento: string;
  estado: EstadoSolicitud;
  enviadaEl: string;
  esperaDiasHabiles: number | null;
  incapacidad: { tipo: "RT" | "EG"; inicio: string } | null;
  prolongada: boolean;
  prioritaria: boolean;
  ruta: "ambulatoria" | "con_ingreso";
  /** Si ya tiene fecha (Q2A): día quirúrgico, turno e inicio. */
  programada: { fecha: string; turno: string | null; inicio: string | null } | null;
  archivos: number;
  /** Retiro lógico (QX, 0891): quién, cuándo y por qué; null si sigue viva. */
  retiro: RetiroSolicitud | null;
  /** Q3B: la causa de la suspensión o cancelación («Material · falta de insumos»). */
  suspension: { tipo: "suspendida" | "cancelada"; causa: string; queFalta: string | null } | null;
}

function suspensionDe(v: unknown): MiSolicitud["suspension"] {
  const x = v as { tipo?: unknown; causa_texto?: unknown; que_falta?: unknown } | null;
  if (
    !x ||
    (x.tipo !== "suspendida" && x.tipo !== "cancelada") ||
    typeof x.causa_texto !== "string"
  )
    return null;
  return {
    tipo: x.tipo,
    causa: x.causa_texto,
    queFalta: typeof x.que_falta === "string" ? x.que_falta : null,
  };
}

export async function leerMisSolicitudes(cliente: ClienteSupabase): Promise<MiSolicitud[]> {
  const { data, error } = await cliente.schema("app").rpc("mis_solicitudes");
  if (error) throw new Error("No se pudieron leer tus solicitudes.");
  const retiros = await leerRetiros(
    cliente,
    (data ?? []).filter((r) => r.estado === "cancelada").map((r) => r.solicitud_id),
  );
  return (data ?? []).map((r) => {
    const p = r.programada as Record<string, unknown> | null;
    return {
      solicitudId: r.solicitud_id,
      cirugiaId: r.cirugia_id,
      paciente: r.paciente,
      edad: r.edad,
      nss: r.nss,
      agregado: r.agregado ?? "",
      diagnostico: r.diagnostico ?? "",
      procedimiento: r.procedimiento ?? "",
      estado: r.estado as EstadoSolicitud,
      enviadaEl: r.enviada_el,
      esperaDiasHabiles: r.espera_dias_habiles ?? null,
      incapacidad:
        (r.incapacidad_tipo === "RT" || r.incapacidad_tipo === "EG") && r.incapacidad_inicio
          ? { tipo: r.incapacidad_tipo, inicio: r.incapacidad_inicio }
          : null,
      prolongada: r.prolongada === true,
      prioritaria: r.prioritaria,
      ruta: r.ruta === "con_ingreso" ? "con_ingreso" : "ambulatoria",
      programada:
        p && typeof p.fecha === "string"
          ? {
              fecha: p.fecha,
              turno: typeof p.turno === "string" ? p.turno : null,
              inicio: typeof p.inicio === "string" ? p.inicio : null,
            }
          : null,
      archivos: r.archivos ?? 0,
      retiro: retiros.get(r.solicitud_id) ?? null,
      suspension: suspensionDe(r.suspension),
    };
  });
}

/**
 * El retiro de las solicitudes canceladas (0891), leído directo de la tabla: su RLS (L-S) ya deja
 * ver lo del servicio de la sesión. «Por mí» = lo retiró quien la mandó (si no, la jefatura).
 */
async function leerRetiros(
  cliente: ClienteSupabase,
  ids: string[],
): Promise<Map<string, RetiroSolicitud>> {
  const mapa = new Map<string, RetiroSolicitud>();
  if (!ids.length) return mapa;
  const { data, error } = await cliente
    .from("solicitudes_externa")
    .select("id, declarado_por, retirada_en, retirada_por, retiro_motivo")
    .in("id", ids)
    .not("retirada_en", "is", null);
  if (error) throw new Error("No se pudieron leer tus solicitudes.");
  for (const f of data ?? []) {
    if (!f.retirada_en || !f.retiro_motivo) continue;
    mapa.set(f.id, {
      en: f.retirada_en,
      motivo: f.retiro_motivo,
      porMi: f.retirada_por === f.declarado_por,
    });
  }
  return mapa;
}

export interface ArchivoDeSolicitud {
  archivoId: string;
  punto: PuntoProtocolo;
  bytes: number;
  subidoEn: string;
  anulado: boolean;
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
  }));
}
