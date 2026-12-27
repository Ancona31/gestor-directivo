"use server";

import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { anularArchivo, ErrorCenso, leerAdjuntos } from "@/lib/datos/censo";
import { capturaVigente, type ClienteDeCaptura } from "@/lib/datos/censo/exigir-captura";
import type { Adjunto } from "@/lib/dominio/censo";
import {
  registrarAdjuntoCompartido,
  registrarAdjuntoImpreso,
  urlDeAdjunto,
} from "@/lib/servidor/adjuntos";

/**
 * Lo que necesitan el visor de adjuntos y la tira de estudios, desde cualquier pantalla (ficha,
 * entrega de guardia…): siempre con la sesión de quien mira. La base decide servicio, RLS y
 * anulación (solo el jefe); cada apertura queda en auditoria.lecturas.
 */

export type ResultadoAdjuntos<T = undefined> =
  { ok: true; valor: T } | { ok: false; error: string; sesionVencida?: boolean };

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";

async function conSesion<T>(
  hacer: (c: ClienteDeCaptura) => Promise<T>,
): Promise<ResultadoAdjuntos<T>> {
  const s = await capturaVigente();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    return { ok: true, valor: await hacer(s.cliente) };
  } catch (e) {
    if (e instanceof ErrorCenso) return { ok: false, error: e.message };
    return { ok: false, error: "No se pudo abrir. Revisa la conexión y vuelve a intentarlo." };
  }
}

/** Solo los datos (sin descargar ninguna imagen). */
export async function leerAdjuntosEstancia(
  estanciaId: string,
): Promise<ResultadoAdjuntos<Adjunto[]>> {
  return conSesion((c) => leerAdjuntos(c, estanciaId));
}

/**
 * URL firmada de 60 s para descargar; queda como «exportar» en la bitácora. Para VER, las direcciones
 * van por GET y juntas (`/api/censo/adjuntos/direcciones`), fuera de la cola de acciones.
 */
export async function urlDeDescarga(
  archivoId: string,
): Promise<ResultadoAdjuntos<{ url: string; mime: string }>> {
  return conSesion(async (c) => {
    const r = await urlDeAdjunto(c, archivoId, { descarga: true });
    return { url: r.url, mime: r.mime };
  });
}

/** Antes de abrir el menú de compartir del teléfono: queda registrado aunque se cancele. */
export async function registrarCompartido(archivoId: string): Promise<ResultadoAdjuntos> {
  return conSesion(async (c) => {
    await registrarAdjuntoCompartido(c, archivoId);
    return undefined;
  });
}

/** Antes de abrir la ventana de imprimir: sin este registro no se imprime. */
export async function registrarImpreso(archivoId: string): Promise<ResultadoAdjuntos> {
  return conSesion(async (c) => {
    await registrarAdjuntoImpreso(c, archivoId);
    return undefined;
  });
}

/** Solo el jefe (la base lo exige), con motivo. */
export async function anularAdjunto(archivoId: string, motivo: string): Promise<ResultadoAdjuntos> {
  if (!motivo.trim()) return { ok: false, error: "Escribe el motivo." };
  return conSesion(async (c) => {
    await anularArchivo(c, archivoId, motivo.trim());
    return undefined;
  });
}
