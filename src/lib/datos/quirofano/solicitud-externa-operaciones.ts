/**
 * Casos de uso de la solicitud de consulta externa (0890, 0891) con el cliente que se reciba:
 * validan la forma, llaman a la base y traducen su error. No conocen Next (ni cookies ni refresco):
 * las acciones de `src/lib/servidor/quirofano/solicitud-externa.ts` comprueban la sesión, les pasan
 * su cliente y refrescan. La base decide quién, el servicio y la unidad (nunca el llamador).
 */
import type { Json } from "@/tipos/bd";
import { choqueDeError, type Choque, type Visto } from "@/lib/dominio/guardado";
import type { VigenciasVistas } from "@/lib/dominio/quirofano/choque-servicio";
import { vistoYClaveValidos } from "./mesa/comun";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { errorComplemento } from "@/lib/dominio/complemento";
import {
  BYTES_POR_ARCHIVO,
  MOTIVO_RETIRO_MAX,
  type CargaSolicitud,
} from "@/lib/dominio/quirofano/solicitud-externa";
import { nssParaGuardar } from "@/lib/dominio/quirofano/nss";
import type { PuntoProtocolo } from "@/lib/dominio/quirofano/vigencias";

export type Hecho<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { valor: T }))
  | { ok: false; error: string; faltas?: string[]; sesionVencida?: boolean };

export const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
export const NO_SE_PUDO = "No se pudo. Revisa la conexión y vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUNTOS: readonly PuntoProtocolo[] = ["laboratorios", "vpo", "vpa"];

interface ErrorBase {
  code?: string;
  message?: string;
  hint?: string | null;
}

/** El mensaje de la base ya viene en llano (22023, P0001); los demás, uno fijo. */
function mensaje(error: ErrorBase | null): { error: string; faltas?: string[] } {
  if (!error) return { error: NO_SE_PUDO };
  const codigo = codigoDeSqlstate(error.code);
  if (codigo === "sin_permiso")
    return { error: "Solo los médicos de base y la jefatura mandan pacientes de la consulta." };
  if (codigo === "no_encontrado") return { error: "Esa solicitud ya no está. Vuelve a cargar." };
  if (codigo === "conflicto_version") return { error: "Alguien más lo cambió. Vuelve a cargar." };
  if ((codigo === "dato_invalido" || codigo === "regla") && error.message) {
    if (error.hint === "protocolo") {
      const cuerpo = error.message.replace(/^Todavía no se puede enviar\.\s*/, "");
      const faltas = cuerpo
        .split(/\.\s+(?=[A-ZÁÉÍÓÚ])/)
        .map((x) => x.replace(/\.$/, "").trim())
        .filter(Boolean);
      return { error: "Todavía no se puede enviar.", faltas };
    }
    return { error: error.message };
  }
  return { error: NO_SE_PUDO };
}

export async function enviarSolicitud(
  cliente: ClienteSupabase,
  carga: CargaSolicitud,
  clave: string,
): Promise<Hecho<{ solicitudId: string }>> {
  if (!UUID.test(clave)) return { ok: false, error: NO_SE_PUDO };
  // 1136: los complementos son obligatorios (la base además rechaza el que es solo el nombre oficial).
  const sinComplemento =
    errorComplemento("cie10", carga?.p_cirugia?.diagnostico_texto) ??
    errorComplemento("cie9", carga?.p_cirugia?.procedimiento_texto);
  if (sinComplemento) return { ok: false, error: sinComplemento };
  const { data, error } = await cliente.schema("app").rpc("fn_solicitar_externa", {
    // Regla única del NSS de Quirófano: a la base van siempre los 10 (sin el verificador).
    p_paciente: {
      ...carga.p_paciente,
      nss: nssParaGuardar(carga.p_paciente?.nss) ?? carga.p_paciente?.nss,
    },
    p_cirugia: carga.p_cirugia,
    p_protocolo: carga.p_protocolo,
    p_incapacidad: carga.p_incapacidad,
    p_material: carga.p_material,
    p_clave: clave,
  });
  if (error || !data) return { ok: false, ...mensaje(error) };
  return { ok: true, valor: { solicitudId: data } };
}

/** Qué pasó con un envío cuya respuesta se perdió. */
export type EnvioAnterior =
  | { estado: "quedo"; paciente: string }
  | { estado: "no_quedo" }
  /** La mandó otra persona del servicio (equipo compartido): a quien pregunta no se le dice nada. */
  | { estado: "ajeno" };

/**
 * ¿Quedó la solicitud de esta clave de envío? Solo lee: la RLS deja ver las del servicio de la
 * sesión y `personalId` (de la sesión, nunca del navegador) distingue las propias.
 */
export async function comprobarEnvio(
  cliente: ClienteSupabase,
  clave: string,
  personalId: string,
): Promise<Hecho<EnvioAnterior>> {
  if (!UUID.test(clave)) return { ok: false, error: NO_SE_PUDO };
  const { data, error } = await cliente
    .from("solicitudes_externa")
    .select("id, declarado_por")
    .eq("clave_idempotencia", clave)
    .maybeSingle();
  if (error) return { ok: false, ...mensaje(error) };
  if (!data) return { ok: true, valor: { estado: "no_quedo" } };
  if (data.declarado_por !== personalId) return { ok: true, valor: { estado: "ajeno" } };
  const { data: mias, error: errorMias } = await cliente.schema("app").rpc("mis_solicitudes");
  if (errorMias) return { ok: false, ...mensaje(errorMias) };
  const paciente = (mias ?? []).find((x) => x.solicitud_id === data.id)?.paciente;
  return { ok: true, valor: { estado: "quedo", paciente: paciente ?? "El paciente" } };
}

/** Reserva un PDF de la solicitud y firma su subida directa a Storage. */
export async function reservarArchivo(
  cliente: ClienteSupabase,
  solicitudId: string,
  punto: PuntoProtocolo,
  bytes: number,
): Promise<Hecho<{ archivoId: string; urlFirmada: string }>> {
  if (!UUID.test(solicitudId) || !PUNTOS.includes(punto)) return { ok: false, error: NO_SE_PUDO };
  if (!Number.isInteger(bytes) || bytes <= 0 || bytes > BYTES_POR_ARCHIVO)
    return { ok: false, error: "El archivo debe pesar menos de 10 MB." };
  const { data, error } = await cliente.schema("app").rpc("fn_reservar_archivo_externa", {
    p_solicitud: solicitudId,
    p_punto: punto,
    p_mime: "application/pdf",
    p_bytes: bytes,
  });
  if (error || !data) return { ok: false, ...mensaje(error) };
  const r = data as { archivo_id: string; bucket: string; ruta: string };
  const { data: firmada, error: errorFirma } = await cliente.storage
    .from(r.bucket)
    .createSignedUploadUrl(r.ruta);
  if (errorFirma || !firmada) {
    console.error(`[externa] Storage no firmó la subida: ${errorFirma?.message ?? "sin URL"}`);
    return { ok: false, error: NO_SE_PUDO };
  }
  return { ok: true, valor: { archivoId: r.archivo_id, urlFirmada: firmada.signedUrl } };
}

export interface ValoresVigencias {
  vpo: number;
  vpa: number;
  laboratorios: number;
  espera: number;
}

/** Las cuatro como quedaron (otra persona pudo cambiar las demás), o qué hay si ya cambiaron la misma. */
export type GuardadoDeVigencias =
  { ok: true; valor: ValoresVigencias } | (Extract<Hecho, { ok: false }> & { choque?: Choque });

export async function guardarVigencias(
  cliente: ClienteSupabase,
  v: ValoresVigencias,
  version: number | null,
  /** La que se tocó, como se veía (1426), y la clave contra repetidos. */
  sinPisar: { visto?: Visto<VigenciasVistas>; clave?: string } = {},
): Promise<GuardadoDeVigencias> {
  if (!vistoYClaveValidos(sinPisar)) return { ok: false, error: NO_SE_PUDO };
  const meses = [v.vpo, v.vpa, v.laboratorios];
  if (meses.some((m) => !Number.isInteger(m) || m < 1 || m > 12))
    return { ok: false, error: "Cada vigencia va de 1 a 12 meses." };
  if (!Number.isInteger(v.espera) || v.espera < 5 || v.espera > 60)
    return { ok: false, error: "El semáforo de espera va de 5 a 60 días hábiles." };
  const { data, error } = await cliente.schema("app").rpc("fn_configurar_vigencias_externa", {
    p_vpo: v.vpo,
    p_vpa: v.vpa,
    p_laboratorios: v.laboratorios,
    p_espera: v.espera,
    p_version: Number.isInteger(version) ? (version as number) : undefined,
    p_visto: sinPisar.visto as Json | undefined,
    p_clave: sinPisar.clave,
  });
  if (error) {
    const choque = choqueDeError(error);
    if (choque) return { ok: false, ...mensaje(error), choque };
    if (codigoDeSqlstate(error.code) === "sin_permiso")
      return { ok: false, error: "Solo la jefatura y su suplente cambian las vigencias." };
    return { ok: false, ...mensaje(error) };
  }
  const r = (data ?? {}) as Partial<ValoresVigencias>;
  const quedo = (k: keyof ValoresVigencias) => (Number.isInteger(r[k]) ? r[k]! : v[k]);
  return {
    ok: true,
    valor: {
      vpo: quedo("vpo"),
      vpa: quedo("vpa"),
      laboratorios: quedo("laboratorios"),
      espera: quedo("espera"),
    },
  };
}

/**
 * Retirar una solicitud de la cola (QX, 0891): el médico, la suya mientras no tenga fecha; el jefe o
 * su suplente, cualquiera sin fecha. Motivo obligatorio. La base decide quién y cuándo; la cirugía
 * sale de la cola y el tablero abierto se entera en vivo.
 */
export async function retirarSolicitud(
  cliente: ClienteSupabase,
  cirugiaId: string,
  motivo: string,
  version: number | null = null,
): Promise<Hecho> {
  if (!UUID.test(cirugiaId)) return { ok: false, error: NO_SE_PUDO };
  const m = typeof motivo === "string" ? motivo.trim() : "";
  if (!m) return { ok: false, error: "Escribe el motivo." };
  if (m.length > MOTIVO_RETIRO_MAX)
    return { ok: false, error: `El motivo cabe en ${MOTIVO_RETIRO_MAX} letras.` };
  const { error } = await cliente.schema("app").rpc("fn_retirar_externa", {
    p_cirugia: cirugiaId,
    p_motivo: m,
    p_version: Number.isInteger(version) ? (version as number) : undefined,
  });
  if (error) {
    if (codigoDeSqlstate(error.code) === "sin_permiso")
      return { ok: false, error: "Solo quien la mandó o la jefatura la retiran." };
    return { ok: false, ...mensaje(error) };
  }
  return { ok: true };
}

/**
 * La jefatura (titular o suplente) la marca como prioritaria, o se lo quita, mientras siga viva. Sube
 * sola al principio de consulta externa. Repetirla no cambia nada.
 */
export async function marcarPrioritaria(
  cliente: ClienteSupabase,
  cirugiaId: string,
  prioritaria: boolean,
): Promise<Hecho> {
  if (!UUID.test(cirugiaId) || typeof prioritaria !== "boolean")
    return { ok: false, error: NO_SE_PUDO };
  const { error } = await cliente
    .schema("app")
    .rpc("fn_prioritaria_externa", { p_cirugia: cirugiaId, p_prioritaria: prioritaria });
  if (!error) return { ok: true };
  if (codigoDeSqlstate(error.code) === "sin_permiso")
    return { ok: false, error: "Solo la jefatura la marca como prioritaria." };
  return { ok: false, ...mensaje(error) };
}

export interface EnvioEstudios {
  /** La fecha de cada estudio que se actualiza («AAAA-MM-DD»). */
  fechas: Partial<Record<PuntoProtocolo, string>>;
  /** La que tenían al abrir. */
  visto: Partial<Record<PuntoProtocolo, string>>;
  clave: string;
}

export type ResultadoEstudios =
  | {
      ok: true;
      /** Lo que sigue faltando de lo que pidieron al suspenderla. */
      faltan: PuntoProtocolo[];
      /** Con esto quedó completa y se le avisó a la jefatura. */
      avisada: boolean;
    }
  | { ok: false; error: string; sesionVencida?: boolean; choque?: Choque | null };

/**
 * Las fechas de los estudios nuevos, uno o varios de una vez (1416): quien mandó la solicitud o la
 * jefatura, mientras no se opere ni esté internado. La base revisa cada fecha y conserva la anterior.
 */
export async function renovarEstudios(
  cliente: ClienteSupabase,
  cirugiaId: string,
  { fechas, visto, clave }: EnvioEstudios,
): Promise<ResultadoEstudios> {
  if (!UUID.test(cirugiaId) || !UUID.test(clave)) return { ok: false, error: NO_SE_PUDO };
  const puntos = PUNTOS.filter((p) => fechas[p] !== undefined);
  if (!puntos.length || puntos.some((p) => !/^\d{4}-\d{2}-\d{2}$/.test(fechas[p]!)))
    return { ok: false, error: "Pon la fecha del estudio nuevo." };
  const solo = (x: EnvioEstudios["fechas"]) => Object.fromEntries(puntos.map((p) => [p, x[p]!]));
  const { data, error } = await cliente.schema("app").rpc("fn_renovar_estudios_externa", {
    p_cirugia: cirugiaId,
    p_fechas: solo(fechas),
    p_visto: solo(visto),
    p_clave: clave,
  });
  if (error) {
    const choque = choqueDeError(error);
    if (codigoDeSqlstate(error.code) === "sin_permiso")
      return { ok: false, error: "Solo quien la mandó o la jefatura actualizan sus estudios." };
    return { ok: false, ...mensaje(error), choque };
  }
  const r = data as { faltan?: unknown; avisada?: unknown } | null;
  const faltan = Array.isArray(r?.faltan) ? r.faltan : [];
  return {
    ok: true,
    faltan: PUNTOS.filter((p) => faltan.includes(p)),
    avisada: r?.avisada === true,
  };
}
