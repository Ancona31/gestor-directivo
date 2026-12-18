/**
 * Lectura del concentrado de solicitudes de la jefatura (E4D): `app.solicitudes_del_servicio`
 * (0995), con el cliente de la sesión. El servicio y la unidad los pone la base (nunca el cliente);
 * solo el jefe y su suplente la leen (los demás, 42501).
 *
 * `desde`/`hasta` (día de envío) quedan para paginar por fecha si un servicio creciera; hoy la
 * pantalla la lee completa y filtra en el navegador.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  CerradaPor,
  EstadoConcentrado,
  EventoSolicitud,
  SolicitudServicio,
} from "@/lib/dominio/quirofano/concentrado";
import type { Json } from "@/tipos/bd";
import { textoParaMostrar } from "@/lib/dominio/quirofano/cie";

const ESTADOS: readonly EstadoConcentrado[] = [
  "en_cola",
  "programada",
  "suspendida",
  "operada",
  "retirada",
  "cancelada",
];
const CERRADA_POR: readonly CerradaPor[] = ["medico", "jefatura", "quirofano"];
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

export async function leerSolicitudesDelServicio(
  cliente: ClienteSupabase,
  rango: { desde?: string; hasta?: string } = {},
): Promise<SolicitudServicio[]> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("solicitudes_del_servicio", { p_desde: rango.desde, p_hasta: rango.hasta });
  if (error) throw new Error("No se pudieron leer las solicitudes del servicio.");
  return (data ?? []).flatMap((r): SolicitudServicio[] => {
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
        ruta: r.ruta === "con_ingreso" ? "con_ingreso" : "ambulatoria",
        protocolo: {
          laboratorios: { fecha: r.laboratorios_fecha, vence: r.laboratorios_vence },
          vpo: { fecha: r.vpo_fecha, vence: r.vpo_vence },
          vpa: { fecha: r.vpa_fecha, vence: r.vpa_vence },
        },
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
