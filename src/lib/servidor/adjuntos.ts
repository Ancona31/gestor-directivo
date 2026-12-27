import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/tipos/bd";
import type { Archivo } from "@/lib/archivos/reglas";
import type { ModalidadEstudio } from "@/lib/dominio/censo";
import { confirmarSubida, urlDeLectura, type SubidaPreparada } from "./archivos";

/**
 * Adjuntos del paciente (ronda 3, 0077–0078) desde el servidor de la app, siempre con el cliente
 * de la SESIÓN (`clienteServidor()`). Reutiliza el flujo del módulo de archivos (archivos.ts):
 *   1. navegador: comprimirEstudio() (estudio) o armar el PDF con las fotos ya comprimidas
 *      (documento; @react-pdf/renderer ya es dependencia);
 *   2. servidor:  prepararSubidaAdjunto() → app.fn_reservar_adjunto (tipo, formato, tope,
 *                 datos y cuota por estancia) + URL firmada de subida;
 *   3. navegador: uploadToSignedUrl(ruta, token, archivo, { contentType, cacheControl: "0" });
 *   4. servidor:  confirmarSubidaAdjunto() → SHA-256 calculado aquí (clave de servicio solo en
 *                 privilegiado/archivos.ts).
 * Abrir: urlDeAdjunto() → URL firmada de 60 s; la apertura queda en auditoria.lecturas.
 * Compartir con el menú del teléfono (si el dueño lo aprueba): registrarAdjuntoCompartido().
 */

type Cliente = SupabaseClient<Database>;

export type EntradaAdjunto =
  | {
      tipo: "estudio";
      mime: "image/jpeg" | "image/png" | "image/webp";
      bytes: number;
      modalidad: ModalidadEstudio;
      /** Región o descripción corta ("Cadera derecha AP"). */
      descripcion?: string;
      /** AAAA-MM-DD del estudio; por omisión, hoy. */
      fecha?: string;
      /** Pendiente de imagen (tele de tórax, Rx de control) al que queda ligado (0135). */
      pendienteId?: string;
      /** Vista de la foto del estudio de la lesión o del resultado (1129): AP, lateral o corte. */
      vista?: "ap" | "lateral" | "corte";
    }
  | {
      tipo: "documento";
      mime: "application/pdf";
      bytes: number;
      titulo: string;
      paginas?: number;
      fecha?: string;
      /** VPO, VPA o ECG de esta estancia al que queda ligado (foto al completarlo, 0120). */
      pendienteId?: string;
      /**
       * Hoja de laboratorio: la batería a la que queda ligada (0145). Se reserva con
       * app.fn_reservar_hoja_laboratorio (título "Hoja de laboratorio", fecha de la toma).
       */
      bateriaId?: string;
    };

export interface SubidaAdjuntoPreparada extends SubidaPreparada {
  adjuntoId: string;
  cuota: { archivos: number; bytes: number; max_archivos: number; max_bytes: number };
}

/** Reserva el adjunto (con sus datos y la cuota) y pide a Storage la URL firmada de subida. */
export async function prepararSubidaAdjunto(
  cliente: Cliente,
  estanciaId: string,
  entrada: EntradaAdjunto,
): Promise<SubidaAdjuntoPreparada> {
  const args = Object.fromEntries(
    Object.entries({
      p_estancia: estanciaId,
      p_tipo: entrada.tipo,
      p_mime: entrada.mime,
      p_bytes: entrada.bytes,
      p_modalidad: entrada.tipo === "estudio" ? entrada.modalidad : undefined,
      p_descripcion: entrada.tipo === "estudio" ? entrada.descripcion : undefined,
      p_titulo: entrada.tipo === "documento" ? entrada.titulo : undefined,
      p_paginas: entrada.tipo === "documento" ? entrada.paginas : undefined,
      p_fecha: entrada.fecha,
      p_pendiente: entrada.pendienteId,
      p_vista: entrada.tipo === "estudio" ? entrada.vista : undefined,
    }).filter(([, v]) => v !== undefined),
  ) as Database["app"]["Functions"]["fn_reservar_adjunto"]["Args"];
  const { data, error } =
    entrada.tipo === "documento" && entrada.bateriaId
      ? await cliente.schema("app").rpc("fn_reservar_hoja_laboratorio", {
          p_bateria: entrada.bateriaId,
          p_bytes: entrada.bytes,
          p_paginas: entrada.paginas ?? 1,
        })
      : await cliente.schema("app").rpc("fn_reservar_adjunto", args);
  if (error || !data) {
    throw new Error(`No se pudo reservar el adjunto: ${error?.message ?? "sin fila"}`);
  }
  const r = data as {
    adjunto_id: string;
    archivo_id: string;
    bucket: string;
    ruta: string;
    cuota: SubidaAdjuntoPreparada["cuota"];
  };
  const { data: firmada, error: errorFirma } = await cliente.storage
    .from(r.bucket)
    .createSignedUploadUrl(r.ruta);
  if (errorFirma || !firmada) {
    // Con el estado HTTP de Storage: sin él, "permiso" de la base y de Storage se confundían.
    const estado = (errorFirma as { statusCode?: string } | null)?.statusCode;
    throw new Error(
      `Storage no firmó la subida: ${errorFirma?.message ?? "sin URL"}${estado ? ` (HTTP ${estado})` : ""}`,
    );
  }
  return {
    adjuntoId: r.adjunto_id,
    archivoId: r.archivo_id,
    bucket: r.bucket,
    ruta: r.ruta,
    token: firmada.token,
    urlFirmada: firmada.signedUrl,
    cuota: r.cuota,
  };
}

/** Confirma la subida de esta sesión (hash calculado en el servidor). */
export async function confirmarSubidaAdjunto(
  cliente: Cliente,
  archivoId: string,
): Promise<Archivo> {
  return confirmarSubida(cliente, archivoId);
}

/** URL firmada de lectura de corta vida; la apertura queda registrada. */
export async function urlDeAdjunto(
  cliente: Cliente,
  archivoId: string,
  opciones: { segundos?: number; descarga?: boolean } = {},
): Promise<{ url: string; mime: string; caducaEn: Date }> {
  return urlDeLectura(cliente, archivoId, {
    ...opciones,
    accion: opciones.descarga ? "exportar" : "ver",
  });
}

/** El registro de una salida del adjunto (quién: la sesión y la persona declarada; cuándo; cuál). */
async function registrarSalida(
  cliente: Cliente,
  funcion: "fn_registrar_compartido" | "fn_registrar_impreso",
  archivoId: string,
): Promise<{ archivoId: string; registradoEn: Date }> {
  const { data, error } = await cliente.schema("app").rpc(funcion, { p_archivo: archivoId });
  if (error || !data) {
    throw new Error(`No se pudo registrar la salida: ${error?.message ?? "sin respuesta"}`);
  }
  const r = data as { archivo_id: string; registrado_en: string };
  return { archivoId: r.archivo_id, registradoEn: new Date(r.registrado_en) };
}

/**
 * Registra que el adjunto salió de la plataforma con el menú de compartir del teléfono. No comparte
 * nada por sí mismo; llamarlo ANTES de abrir el menú, para que quede aunque se cancele.
 */
export function registrarAdjuntoCompartido(cliente: Cliente, archivoId: string) {
  return registrarSalida(cliente, "fn_registrar_compartido", archivoId);
}

/** Registra que el adjunto se mandó a imprimir (1404). También ANTES de abrir la ventana. */
export function registrarAdjuntoImpreso(cliente: Cliente, archivoId: string) {
  return registrarSalida(cliente, "fn_registrar_impreso", archivoId);
}
