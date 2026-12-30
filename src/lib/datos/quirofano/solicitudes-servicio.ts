/**
 * Lectura del concentrado de solicitudes de la jefatura (E4D), con el cliente de la sesión. El
 * servicio y la unidad los pone la base (nunca el cliente); solo el jefe y su suplente la leen (los
 * demás, 42501). Con `mias` (1416), las que mandó quien mira, para «Mis solicitudes».
 *
 * Las abiertas llegan siempre; las cerradas, por tramos de 3 meses según el día en que se cerraron
 * (1298, `app.concentrado_solicitudes`). Lo que no se cargó se cuenta (`anteriores`) y el buscador
 * también lo encuentra (`app.concentrado_buscar`).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  CerradaPor,
  EstadoConcentrado,
  EstudiosSolicitud,
  EventoSolicitud,
  MedicoDeBase,
  SolicitudServicio,
  TramoConcentrado,
} from "@/lib/dominio/quirofano/concentrado";
import type { Database, Json } from "@/tipos/bd";
import { textoParaMostrar } from "@/lib/dominio/quirofano/cie";
import { PUNTOS_PROTOCOLO } from "@/lib/dominio/quirofano/vigencias";

const ESTADOS: readonly EstadoConcentrado[] = [
  "en_cola",
  "programada",
  "suspendida",
  "operada",
  "retirada",
  "cancelada",
];
const CERRADA_POR: readonly CerradaPor[] = ["medico", "jefatura", "quirofano", "urgencia"];
const TIPOS_EVENTO: readonly EventoSolicitud["tipo"][] = [
  "solicitada",
  "programada",
  "desprogramada",
  "suspendida",
  "cancelada",
  "operada",
  "retirada",
  "quitada",
];

const texto = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

function historialDe(v: Json): EventoSolicitud[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const e = x as Record<string, unknown> | null;
    if (!e || typeof e.en !== "string") return [];
    const tipo = TIPOS_EVENTO.find((t) => t === e.tipo);
    if (!tipo) return [];
    return [
      {
        en: e.en,
        tipo,
        texto: texto(e.texto),
        por: texto(e.por),
        fecha: texto(e.fecha),
        turno: texto(e.turno),
        inicio: texto(e.inicio),
      },
    ];
  });
}

function estudiosDe(v: Json | undefined): EstudiosSolicitud | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const faltan = Array.isArray(v.faltan) ? v.faltan : [];
  const por = objeto(v.por ?? null);
  const piso = v.piso ? objeto(v.piso) : null;
  return {
    faltan: PUNTOS_PROTOCOLO.filter((p) => faltan.includes(p)),
    por: Object.fromEntries(
      PUNTOS_PROTOCOLO.flatMap((p) => {
        const q = objeto(por[p] ?? null);
        const nombre = texto(q.nombre);
        const en = texto(q.en);
        return nombre && en ? [[p, { nombre, en }]] : [];
      }),
    ),
    piso: piso && {
      cama: texto(piso.cama),
      laboratorios: texto(piso.laboratorios),
      vpo: texto(piso.vpo),
      vpa: texto(piso.vpa),
    },
  };
}

/** Un renglón tal como lo arma la base (las lecturas de 1298 lo mandan dentro de un JSON). */
type Fila = Database["app"]["Functions"]["solicitudes_del_servicio"]["Returns"][number] & {
  telefonos?: string[];
  observaciones?: string | null;
  prioritaria_en?: string | null;
};

const objeto = (v: Json): Record<string, Json | undefined> =>
  v && typeof v === "object" && !Array.isArray(v) ? v : {};
const filasDe = (v: Json | undefined) => (Array.isArray(v) ? v : []) as unknown as Fila[];
const entero = (v: Json | undefined) => (typeof v === "number" ? v : 0);

/**
 * `meses` = 0: la primera carga (todas las abiertas y las cerradas de los últimos 3 meses). Con los
 * meses ya mostrados: solo las cerradas del tramo que sigue.
 */
export async function leerConcentrado(
  cliente: ClienteSupabase,
  meses = 0,
  mias = false,
): Promise<TramoConcentrado> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("concentrado_solicitudes", { p_meses: meses, p_mias: mias });
  if (error) throw new Error("No se pudieron leer las solicitudes del servicio.");
  const r = objeto(data);
  return {
    desde: texto(r.desde) ?? "",
    meses: entero(r.meses),
    anteriores: entero(r.anteriores),
    solicitudes: solicitudesDe(filasDe(r.filas)),
  };
}

/** Busca en las cerradas de antes de esos meses. `total` puede pasar de las que llegan (50). */
export async function buscarEnAnteriores(
  cliente: ClienteSupabase,
  buscado: string,
  meses: number,
  mias = false,
): Promise<{ total: number; solicitudes: SolicitudServicio[] }> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("concentrado_buscar", { p_texto: buscado, p_meses: meses, p_mias: mias });
  if (error) throw new Error("No se pudo buscar en las solicitudes anteriores.");
  const r = objeto(data);
  return { total: entero(r.total), solicitudes: solicitudesDe(filasDe(r.filas)) };
}

/**
 * Los médicos de base del servicio, activos y de baja (la RLS solo da los del servicio de la
 * sesión), para el selector «Médico de base».
 */
export async function leerMedicosDeBase(cliente: ClienteSupabase): Promise<MedicoDeBase[]> {
  const { data, error } = await cliente
    .from("personal")
    .select("id, nombre_completo, activo, medicos_base!medicos_base_personal(matricula)")
    .eq("tipo", "medico_base")
    .order("nombre_completo");
  if (error) throw new Error("No se pudieron leer los médicos de base del servicio.");
  return data.map((p) => ({
    id: p.id,
    nombre: p.nombre_completo,
    matricula: [p.medicos_base].flat()[0]?.matricula ?? null,
    activo: p.activo,
  }));
}

function solicitudesDe(filas: Fila[]): SolicitudServicio[] {
  return filas.flatMap((r): SolicitudServicio[] => {
    const estado = ESTADOS.find((e) => e === r.estado);
    if (!estado) return [];
    const semaforo =
      r.espera_semaforo === "verde" ||
      r.espera_semaforo === "naranja" ||
      r.espera_semaforo === "rojo"
        ? r.espera_semaforo
        : null;
    return [
      {
        solicitudId: r.solicitud_id,
        cirugiaId: r.cirugia_id,
        version: r.version,
        pacienteId: r.paciente_id,
        paciente: r.paciente,
        edad: r.edad,
        nss: r.nss ?? "",
        agregado: r.agregado ?? "",
        telefonos: r.telefonos ?? [],
        observaciones: r.observaciones ?? "",
        estado,
        cerradaPor: CERRADA_POR.find((c) => c === r.cerrada_por) ?? null,
        motivo: texto(r.motivo),
        queFalta: texto(r.que_falta),
        medicoId: r.medico_id,
        medico: r.medico ?? "",
        mia: r.mia === true,
        cirujano: texto(r.cirujano),
        enviadaEl: r.enviada_el,
        enviadaEn: r.enviada_en,
        programadaEl: texto(r.programada_el),
        fechaCirugia: texto(r.fecha_cirugia),
        turno: texto(r.turno),
        inicio: texto(r.inicio),
        propuesta: r.programacion_estado === "propuesta",
        sala: texto(r.sala),
        operadaEl: texto(r.operada_el),
        suspendidaEl: texto(r.suspendida_el),
        cerradaEl: texto(r.cerrada_el),
        espera: r.espera_dias_habiles ?? 0,
        esperaCorre: r.espera_corre === true,
        semaforo,
        incapacidad:
          (r.incapacidad_tipo === "RT" || r.incapacidad_tipo === "EG") && r.incapacidad_inicio
            ? {
                tipo: r.incapacidad_tipo,
                inicio: r.incapacidad_inicio,
                dias: r.dias_incapacidad ?? 0,
                prolongada: r.prolongada === true,
              }
            : null,
        diagnosticoCie10: r.diagnostico_cie10 ?? "",
        // La base manda el complemento en «diagnostico» y el nombre del catálogo aparte (1134).
        diagnostico: textoParaMostrar(r.diagnostico, r.diagnostico_catalogo),
        diagnosticoComplemento: (r.diagnostico ?? "").trim(),
        diagnosticoCatalogo: r.diagnostico_catalogo ?? "",
        diagnosticoGrupo: r.diagnostico_grupo ?? "",
        diagnosticoGrupoTexto: r.diagnostico_grupo_texto ?? "",
        procedimientoCie9: r.procedimiento_cie9 ?? "",
        procedimiento: textoParaMostrar(r.procedimiento, r.procedimiento_catalogo),
        procedimientoComplemento: (r.procedimiento ?? "").trim(),
        procedimientoCatalogo: r.procedimiento_catalogo ?? "",
        prioritaria: r.prioritaria === true,
        prioritariaEn: r.prioritaria_en ?? null,
        ruta: r.ruta === "con_ingreso" ? "con_ingreso" : "ambulatoria",
        protocolo: {
          laboratorios: { fecha: r.laboratorios_fecha, vence: r.laboratorios_vence },
          vpo: { fecha: r.vpo_fecha, vence: r.vpo_vence },
          vpa: { fecha: r.vpa_fecha, vence: r.vpa_vence },
        },
        estudios: estudiosDe(r.estudios),
        archivos: r.archivos ?? 0,
        requiereMaterial: r.requiere_material === true,
        material:
          r.material_nombre && r.material_estado
            ? { nombre: r.material_nombre, estado: r.material_estado }
            : null,
        sangre:
          r.sangre_paquetes && r.sangre_tipo
            ? { paquetes: r.sangre_paquetes, tipo: r.sangre_tipo }
            : null,
        vecesSuspendida: r.veces_suspendida ?? 0,
        historial: historialDe(r.historial),
      },
    ];
  });
}
