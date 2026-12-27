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
 *                                    retiro (0891) si se sacó de la cola y la causa si se
 *                                    suspendió o canceló (las dos en la misma lectura, 0954).
 *  - leerArchivosDeSolicitud(id)     archivos confirmados de una solicitud (por punto).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  EstadoSolicitud,
  FilaColaExterna,
  RetiroSolicitud,
} from "@/lib/dominio/quirofano/solicitud-externa";
import { VIGENCIAS_DE_FABRICA, type PuntoProtocolo } from "@/lib/dominio/quirofano/vigencias";
import type { ProtocoloExterna, VigenciasMeses } from "@/lib/dominio/quirofano/vigencias";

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

export interface FechaProgramada {
  fecha: string;
  turno: string | null;
  inicio: string | null;
  /** Todavía no es firme: la solicitud sigue en la cola y esta fecha no se enseña al médico. */
  propuesta: boolean;
}

export interface MiSolicitud {
  solicitudId: string;
  cirugiaId: string;
  paciente: string;
  edad: number;
  nss: string;
  agregado: string;
  /** Lo que se muestra: el complemento o, sin él, el nombre de respaldo (1136). */
  diagnostico: string;
  diagnosticoCie10: string;
  procedimiento: string;
  procedimientoCie9: string;
  estado: EstadoSolicitud;
  enviadaEl: string;
  esperaDiasHabiles: number | null;
  incapacidad: { tipo: "RT" | "EG"; inicio: string } | null;
  prolongada: boolean;
  prioritaria: boolean;
  ruta: "ambulatoria" | "con_ingreso";
  /** Si ya tiene fecha (Q2A): día quirúrgico, turno e inicio. */
  programada: FechaProgramada | null;
  archivos: number;
  /** Retiro lógico (QX, 0891): quién, cuándo y por qué; null si sigue viva. */
  retiro: RetiroSolicitud | null;
  /** Q3B: la causa de la suspensión o cancelación («Material · falta de insumos»). */
  suspension: {
    tipo: "suspendida" | "cancelada";
    causa: string;
    queFalta: string | null;
    /** Cuándo se registró. */
    en: string | null;
  } | null;
  /** Fechas del protocolo declarado, solo de las que siguen vivas; null si no se pudieron leer. */
  protocolo: ProtocoloExterna | null;
}

function suspensionDe(v: unknown): MiSolicitud["suspension"] {
  const x = v as {
    tipo?: unknown;
    causa_texto?: unknown;
    que_falta?: unknown;
    en?: unknown;
  } | null;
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
    en: typeof x.en === "string" ? x.en : null,
  };
}

/** Cuántas manda la base de una vez (`app.mis_solicitudes`): las más recientes. */
export const TOPE_MIS_SOLICITUDES = 200;

export async function leerMisSolicitudes(cliente: ClienteSupabase): Promise<MiSolicitud[]> {
  const { data, error } = await cliente.schema("app").rpc("mis_solicitudes");
  if (error) throw new Error("No se pudieron leer tus solicitudes.");
  const vivas = (data ?? []).filter(
    (r) => !r.retiro && ["en_cola", "programada", "suspendida"].includes(r.estado),
  );
  const protocolos = await leerProtocolos(
    cliente,
    vivas.map((r) => r.solicitud_id),
  );
  return (data ?? []).map((r) => {
    const p = r.programada as Record<string, unknown> | null;
    const programada: FechaProgramada | null =
      p && typeof p.fecha === "string"
        ? {
            fecha: p.fecha,
            turno: typeof p.turno === "string" ? p.turno : null,
            inicio: typeof p.inicio === "string" ? p.inicio : null,
            // Solo es firme si la base lo dice.
            propuesta: p.estado !== "programada",
          }
        : null;
    return {
      solicitudId: r.solicitud_id,
      cirugiaId: r.cirugia_id,
      paciente: r.paciente,
      edad: r.edad,
      nss: r.nss,
      agregado: r.agregado ?? "",
      diagnostico: r.diagnostico ?? "",
      diagnosticoCie10: r.diagnostico_cie10 ?? "",
      procedimiento: r.procedimiento ?? "",
      procedimientoCie9: r.procedimiento_cie9 ?? "",
      // Aquí se decide, para que computadora y teléfono digan lo mismo.
      estado:
        r.estado === "en_cola" && programada && !programada.propuesta
          ? "programada"
          : (r.estado as EstadoSolicitud),
      enviadaEl: r.enviada_el,
      esperaDiasHabiles: r.espera_dias_habiles ?? null,
      incapacidad:
        (r.incapacidad_tipo === "RT" || r.incapacidad_tipo === "EG") && r.incapacidad_inicio
          ? { tipo: r.incapacidad_tipo, inicio: r.incapacidad_inicio }
          : null,
      prolongada: r.prolongada === true,
      prioritaria: r.prioritaria,
      ruta: r.ruta === "con_ingreso" ? "con_ingreso" : "ambulatoria",
      programada,
      archivos: r.archivos ?? 0,
      retiro: retiroDe(r.retiro),
      suspension: suspensionDe(r.suspension),
      protocolo: protocolos.get(r.solicitud_id) ?? null,
    };
  });
}

/**
 * Las fechas del protocolo de unas solicitudes (la RLS solo da las del servicio de la sesión). De
 * 50 en 50: los ids van en la dirección. Si falla, la lista se ve igual, sin avisar de vencidos.
 */
async function leerProtocolos(
  cliente: ClienteSupabase,
  ids: readonly string[],
): Promise<Map<string, ProtocoloExterna>> {
  const tandas = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) =>
    ids.slice(i * 50, i * 50 + 50),
  );
  const respuestas = await Promise.all(
    tandas.map((tanda) =>
      cliente
        .from("solicitudes_externa")
        .select("id, labs_fecha, vpo_fecha, vpa_fecha")
        .in("id", tanda),
    ),
  );
  return new Map(
    respuestas.flatMap(({ data }) =>
      (data ?? []).map((x): [string, ProtocoloExterna] => [
        x.id,
        { laboratorios: x.labs_fecha, vpo: x.vpo_fecha, vpa: x.vpa_fecha },
      ]),
    ),
  );
}

/** El retiro (0891) como lo da `app.mis_solicitudes` (0954): `{en, motivo, por_mi}` o null. */
function retiroDe(v: unknown): RetiroSolicitud | null {
  const x = v as { en?: unknown; motivo?: unknown; por_mi?: unknown } | null;
  if (!x || typeof x.en !== "string" || typeof x.motivo !== "string") return null;
  return { en: x.en, motivo: x.motivo, porMi: x.por_mi === true };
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
