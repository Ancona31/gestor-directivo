"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaConNombre, capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { buscarProcedimientosQuirofano } from "@/lib/datos/quirofano/procedimientos";
import {
  leerArchivosDeSolicitud,
  type ArchivoDeSolicitud,
} from "@/lib/datos/quirofano/solicitud-externa";
import * as casos from "@/lib/datos/quirofano/solicitud-externa-operaciones";
import {
  NO_SE_PUDO,
  SESION_VENCIDA,
  type EnvioAnterior,
  type Hecho,
  type ValoresVigencias,
} from "@/lib/datos/quirofano/solicitud-externa-operaciones";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
import type { CargaSolicitud } from "@/lib/dominio/quirofano/solicitud-externa";
import type { PuntoProtocolo } from "@/lib/dominio/quirofano/vigencias";
import { confirmarSubida, urlDeLectura } from "@/lib/servidor/archivos";

/**
 * Acciones de la solicitud de consulta externa (0890). La base decide todo con la sesión: quién
 * manda (médico de base o jefe; los residentes no), el servicio y la unidad (nunca del navegador),
 * que el protocolo esté completo y vigente, el paciente por NSS + agregado de la unidad.
 *
 *  - enviarSolicitudExterna(carga, clave)          manda a la cola; la misma clave no duplica.
 *  - comprobarEnvioExterna(clave)                  si quedó un envío cuya respuesta se perdió.
 *  - prepararArchivoExterna(solicitud, punto, bytes) reserva un PDF y su URL firmada de subida.
 *  - confirmarArchivoExterna(archivo)               tras el PUT, el SHA-256 lo calcula el servidor.
 *  - abrirArchivoExterna(archivo)                   URL firmada de lectura de 60 s (queda anotado).
 *  - archivosDeSolicitudAccion(solicitud)           los archivos confirmados de una solicitud.
 *  - buscarOperacionExterna(texto)                 buscador CIE-9 (lo usa el ingreso de Piso).
 *  - guardarVigenciasExterna(valores, version)      jefe y suplente.
 *  - retirarSolicitudExterna(cirugia, motivo, version)  quien la mandó (sin fecha) o la jefatura.
 *  - marcarSolicitudPrioritaria(cirugia, sí o no)  la jefatura.
 *  - renovarEstudiosExterna(cirugia, envio)          las fechas de los estudios nuevos (1416).
 * El archivo nunca pasa por aquí: el navegador lo sube directo a Storage.
 *
 * Aquí solo se comprueba la sesión y se refresca: validación, llamada a la base y mensajes viven en
 * `src/lib/datos/quirofano/solicitud-externa-operaciones.ts`.
 */

export type { Hecho, ValoresVigencias } from "@/lib/datos/quirofano/solicitud-externa-operaciones";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function enviarSolicitudExterna(
  carga: CargaSolicitud,
  clave: string,
): Promise<Hecho<{ solicitudId: string }>> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const r = await casos.enviarSolicitud(s.cliente, carga, clave);
  if (r.ok) refresh();
  return r;
}

export async function comprobarEnvioExterna(clave: string): Promise<Hecho<EnvioAnterior>> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s?.captura.personalId) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  return casos.comprobarEnvio(s.cliente, clave, s.captura.personalId);
}

export async function prepararArchivoExterna(
  solicitudId: string,
  punto: PuntoProtocolo,
  bytes: number,
): Promise<Hecho<{ archivoId: string; urlFirmada: string }>> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  return casos.reservarArchivo(s.cliente, solicitudId, punto, bytes);
}

export async function confirmarArchivoExterna(archivoId: string): Promise<Hecho> {
  if (!UUID.test(archivoId)) return { ok: false, error: NO_SE_PUDO };
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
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
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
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
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    return { ok: true, valor: await leerArchivosDeSolicitud(s.cliente, solicitudId) };
  } catch {
    return { ok: false, error: NO_SE_PUDO };
  }
}

/**
 * El ingreso de Piso (Quirófano busca por /api/quirofano/cie). Solo cirugías, con el diccionario del
 * cirujano (QB); null = no se pudo buscar ahora.
 */
export async function buscarOperacionExterna(texto: string): Promise<OpcionCie[] | null> {
  const s = await capturaVigente();
  if (!s || s === SIN_COMPROBAR) return null;
  return buscarProcedimientosQuirofano(s.cliente, String(texto ?? "")).catch(() => null);
}

export async function guardarVigenciasExterna(
  v: ValoresVigencias,
  version: number | null,
  sinPisar?: Parameters<typeof casos.guardarVigencias>[3],
): Promise<casos.GuardadoDeVigencias> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const r = await casos.guardarVigencias(s.cliente, v, version, sinPisar);
  if (r.ok) refresh();
  return r;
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
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const r = await casos.retirarSolicitud(s.cliente, cirugiaId, motivo, version);
  if (r.ok) refresh();
  return r;
}

/** La jefatura la marca como prioritaria, o se lo quita. */
export async function marcarSolicitudPrioritaria(
  cirugiaId: string,
  prioritaria: boolean,
): Promise<Hecho> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const r = await casos.marcarPrioritaria(s.cliente, cirugiaId, prioritaria);
  if (r.ok) refresh();
  return r;
}

/** Las fechas de los estudios nuevos (1416); la base decide quién y qué fechas. */
export async function renovarEstudiosExterna(
  cirugiaId: string,
  envio: casos.EnvioEstudios,
): Promise<casos.ResultadoEstudios> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const r = await casos.renovarEstudios(s.cliente, cirugiaId, envio);
  // Si otra persona se adelantó, lo de arriba también tiene que enseñar lo suyo.
  if (r.ok || ("choque" in r && r.choque)) refresh();
  return r;
}
