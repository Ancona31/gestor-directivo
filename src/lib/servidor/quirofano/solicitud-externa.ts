"use server";

import { refresh } from "next/cache";
import { capturaConNombre, capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { buscarCie10 } from "@/lib/datos/quirofano/cie";
import { buscarProcedimientosQuirofano } from "@/lib/datos/quirofano/procedimientos";
import {
  leerArchivosDeSolicitud,
  type ArchivoDeSolicitud,
} from "@/lib/datos/quirofano/solicitud-externa";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
import {
  BYTES_POR_ARCHIVO,
  MOTIVO_RETIRO_MAX,
  type CargaSolicitud,
} from "@/lib/dominio/quirofano/solicitud-externa";
import type { PuntoProtocolo } from "@/lib/dominio/quirofano/vigencias";
import { confirmarSubida, urlDeLectura } from "@/lib/servidor/archivos";

/**
 * Acciones de la solicitud de consulta externa (0890). La base decide todo con la sesión: quién
 * manda (médico de base o jefe; los residentes no), el servicio y la unidad (nunca del navegador),
 * que el protocolo esté completo y vigente, el paciente por NSS + agregado de la unidad.
 *
 *  - enviarSolicitudExterna(carga, clave)          manda a la cola; la misma clave no duplica.
 *  - prepararArchivoExterna(solicitud, punto, bytes) reserva un PDF y su URL firmada de subida.
 *  - confirmarArchivoExterna(archivo)               tras el PUT, el SHA-256 lo calcula el servidor.
 *  - abrirArchivoExterna(archivo)                   URL firmada de lectura de 60 s (queda anotado).
 *  - archivosDeSolicitudAccion(solicitud)           los archivos confirmados de una solicitud.
 *  - buscarDiagnosticoExterna / buscarOperacionExterna  buscadores CIE-10 y CIE-9.
 *  - guardarVigenciasExterna(valores, version)      jefe y suplente.
 *  - retirarSolicitudExterna(cirugia, motivo, version)  quien la mandó (sin fecha) o la jefatura.
 * El archivo nunca pasa por aquí: el navegador lo sube directo a Storage.
 */

export type Hecho<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { valor: T }))
  | { ok: false; error: string; faltas?: string[]; sesionVencida?: boolean };

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
const NO_SE_PUDO = "No se pudo. Revisa la conexión y vuelve a intentarlo.";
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
  if (error.code === "42501")
    return { error: "Solo los médicos de base y la jefatura mandan pacientes de la consulta." };
  if (error.code === "P0002") return { error: "Esa solicitud ya no está. Vuelve a cargar." };
  if (error.code === "40001") return { error: "Alguien más lo cambió. Vuelve a cargar." };
  if ((error.code === "22023" || error.code === "P0001") && error.message) {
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

export async function enviarSolicitudExterna(
  carga: CargaSolicitud,
  clave: string,
): Promise<Hecho<{ solicitudId: string }>> {
  if (!UUID.test(clave)) return { ok: false, error: NO_SE_PUDO };
  const s = await capturaConNombre();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const { data, error } = await s.cliente.schema("app").rpc("fn_solicitar_externa", {
    p_paciente: carga.p_paciente,
    p_cirugia: carga.p_cirugia,
    p_protocolo: carga.p_protocolo,
    p_incapacidad: carga.p_incapacidad,
    p_material: carga.p_material,
    p_clave: clave,
  });
  if (error || !data) return { ok: false, ...mensaje(error) };
  refresh();
  return { ok: true, valor: { solicitudId: data } };
}

export async function prepararArchivoExterna(
  solicitudId: string,
  punto: PuntoProtocolo,
  bytes: number,
): Promise<Hecho<{ archivoId: string; urlFirmada: string }>> {
  if (!UUID.test(solicitudId) || !PUNTOS.includes(punto)) return { ok: false, error: NO_SE_PUDO };
  if (!Number.isInteger(bytes) || bytes <= 0 || bytes > BYTES_POR_ARCHIVO)
    return { ok: false, error: "El archivo debe pesar menos de 10 MB." };
  const s = await capturaConNombre();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const { data, error } = await s.cliente.schema("app").rpc("fn_reservar_archivo_externa", {
    p_solicitud: solicitudId,
    p_punto: punto,
    p_mime: "application/pdf",
    p_bytes: bytes,
  });
  if (error || !data) return { ok: false, ...mensaje(error) };
  const r = data as { archivo_id: string; bucket: string; ruta: string };
  const { data: firmada, error: errorFirma } = await s.cliente.storage
    .from(r.bucket)
    .createSignedUploadUrl(r.ruta);
  if (errorFirma || !firmada) {
    console.error(`[externa] Storage no firmó la subida: ${errorFirma?.message ?? "sin URL"}`);
    return { ok: false, error: NO_SE_PUDO };
  }
  return { ok: true, valor: { archivoId: r.archivo_id, urlFirmada: firmada.signedUrl } };
}

export async function confirmarArchivoExterna(archivoId: string): Promise<Hecho> {
  if (!UUID.test(archivoId)) return { ok: false, error: NO_SE_PUDO };
  const s = await capturaConNombre();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    await confirmarSubida(s.cliente, archivoId);
  } catch (e) {
    console.error(`[externa] no se confirmó el archivo: ${e instanceof Error ? e.message : e}`);
    return { ok: false, error: NO_SE_PUDO };
  }
  refresh();
  return { ok: true };
}

export async function abrirArchivoExterna(archivoId: string): Promise<Hecho<{ url: string }>> {
  if (!UUID.test(archivoId)) return { ok: false, error: NO_SE_PUDO };
  const s = await capturaVigente();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const { url } = await urlDeLectura(s.cliente, archivoId, { segundos: 60 });
    return { ok: true, valor: { url } };
  } catch {
    return { ok: false, error: "Ese archivo no está disponible." };
  }
}

export async function archivosDeSolicitudAccion(
  solicitudId: string,
): Promise<Hecho<ArchivoDeSolicitud[]>> {
  if (!UUID.test(solicitudId)) return { ok: false, error: NO_SE_PUDO };
  const s = await capturaVigente();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    return { ok: true, valor: await leerArchivosDeSolicitud(s.cliente, solicitudId) };
  } catch {
    return { ok: false, error: NO_SE_PUDO };
  }
}

/** null = no se pudo buscar ahora (el buscador lo dice y deja reintentar). */
export async function buscarDiagnosticoExterna(texto: string): Promise<OpcionCie[] | null> {
  const s = await capturaVigente();
  if (!s) return null;
  return buscarCie10(s.cliente, String(texto ?? "")).catch(() => null);
}

/** Solo cirugías, con el diccionario del cirujano (QB): el mismo buscador de todo Quirófano. */
export async function buscarOperacionExterna(texto: string): Promise<OpcionCie[] | null> {
  const s = await capturaVigente();
  if (!s) return null;
  return buscarProcedimientosQuirofano(s.cliente, String(texto ?? "")).catch(() => null);
}

export interface ValoresVigencias {
  vpo: number;
  vpa: number;
  laboratorios: number;
  espera: number;
}

export async function guardarVigenciasExterna(
  v: ValoresVigencias,
  version: number | null,
): Promise<Hecho> {
  const meses = [v.vpo, v.vpa, v.laboratorios];
  if (meses.some((m) => !Number.isInteger(m) || m < 1 || m > 12))
    return { ok: false, error: "Cada vigencia va de 1 a 12 meses." };
  if (!Number.isInteger(v.espera) || v.espera < 5 || v.espera > 60)
    return { ok: false, error: "El semáforo de espera va de 5 a 60 días hábiles." };
  const s = await capturaConNombre();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const { error } = await s.cliente.schema("app").rpc("fn_configurar_vigencias_externa", {
    p_vpo: v.vpo,
    p_vpa: v.vpa,
    p_laboratorios: v.laboratorios,
    p_espera: v.espera,
    p_version: Number.isInteger(version) ? (version as number) : undefined,
  });
  if (error) {
    if (error.code === "42501")
      return { ok: false, error: "Solo la jefatura y su suplente cambian las vigencias." };
    return { ok: false, ...mensaje(error) };
  }
  refresh();
  return { ok: true };
}

/**
 * Retirar una solicitud de la cola (QX, 0891): el médico, la suya mientras no tenga fecha; el jefe o
 * su suplente, cualquiera sin fecha. Motivo obligatorio. La base decide quién y cuándo; la cirugía
 * sale de la cola y el tablero abierto se entera en vivo.
 */
export async function retirarSolicitudExterna(
  cirugiaId: string,
  motivo: string,
  version: number | null = null,
): Promise<Hecho> {
  if (!UUID.test(cirugiaId)) return { ok: false, error: NO_SE_PUDO };
  const m = typeof motivo === "string" ? motivo.trim() : "";
  if (!m) return { ok: false, error: "Escribe el motivo." };
  if (m.length > MOTIVO_RETIRO_MAX)
    return { ok: false, error: `El motivo cabe en ${MOTIVO_RETIRO_MAX} letras.` };
  const s = await capturaConNombre();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const { error } = await s.cliente.schema("app").rpc("fn_retirar_externa", {
    p_cirugia: cirugiaId,
    p_motivo: m,
    p_version: Number.isInteger(version) ? (version as number) : undefined,
  });
  if (error) {
    if (error.code === "42501")
      return { ok: false, error: "Solo quien la mandó o la jefatura la retiran." };
    return { ok: false, ...mensaje(error) };
  }
  refresh();
  return { ok: true };
}
