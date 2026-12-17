"use server";

import { headers } from "next/headers";
import { clienteServidor } from "@/lib/datos/servidor";
import * as casos from "@/lib/datos/quirofano/acta-colegiada-operaciones";
import type { Fallo } from "@/lib/datos/quirofano/acta-colegiada-operaciones";
import { leerActas, type Actas } from "@/lib/datos/quirofano/colegiada-directorio";
import {
  direccionFotoActa,
  ErrorFotoActa,
  subirFotoActa,
} from "@/lib/servidor/privilegiado/foto-acta";
import {
  enlaceDelModerador,
  type AccionEnlace,
  type ResultadoEnlace,
} from "@/lib/servidor/privilegiado/enlace-colegiada";
import { origenPublico } from "@/lib/servidor/origen";

/**
 * Acciones del acta y del enlace público de la colegiada (E4C, 0992–0993). La sesión manda: la
 * base comprueba al moderador (o a quien ve la colegiada) y que el ciclo o el acta son de SU
 * unidad. Ningún id llega a la clave de servicio sin pasar antes por la sesión
 * (privilegiado/foto-acta.ts, privilegiado/enlace-colegiada.ts).
 *
 * El anexo, quitar la foto y el envío automático viven en
 * `src/lib/datos/quirofano/acta-colegiada-operaciones.ts`; aquí solo se les pasa el cliente de la
 * sesión. Lo que usa la clave de servicio (foto y enlace) se queda aquí.
 */

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIMES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
const MAXIMO_FOTO = 20 * 1024 * 1024;

export async function leerActasAccion(): Promise<Actas | null> {
  return leerActas(await clienteServidor());
}

/** «Generar anexo»: los cambios posteriores al cierre que aún no están en un anexo. */
export async function generarAnexoAccion(
  cicloId: string,
  clave: string,
): Promise<{ ok: true; id: string; numero: string } | Fallo> {
  return casos.generarAnexo(await clienteServidor(), cicloId, clave);
}

/** «Subir foto del acta firmada» (opcional; el papel sigue siendo el original). */
export async function subirFotoActaAccion(
  datos: FormData,
): Promise<{ ok: true; subidaEn: string; por: string } | Fallo> {
  const actaId = String(datos.get("acta") ?? "");
  const archivo = datos.get("foto");
  if (!UUID.test(actaId) || !(archivo instanceof File))
    return { ok: false, error: "Elige la foto." };
  if (!(MIMES as readonly string[]).includes(archivo.type))
    return { ok: false, error: "La foto va en JPG, PNG, WEBP o PDF." };
  if (archivo.size < 1 || archivo.size > MAXIMO_FOTO)
    return { ok: false, error: "La foto pesa más de 20 MB." };
  try {
    const r = await subirFotoActa(
      await clienteServidor(),
      actaId,
      new Uint8Array(await archivo.arrayBuffer()),
      archivo.type,
    );
    return { ok: true, ...r };
  } catch (e) {
    if (e instanceof ErrorFotoActa) return { ok: false, error: e.message };
    return { ok: false, error: "No se pudo subir la foto. Vuelve a intentarlo." };
  }
}

export async function quitarFotoActaAccion(actaId: string): Promise<{ ok: true } | Fallo> {
  return casos.quitarFotoActa(await clienteServidor(), actaId);
}

/** Dirección de 60 segundos para ver la foto del acta firmada. */
export async function verFotoActaAccion(
  actaId: string,
): Promise<{ ok: true; url: string } | Fallo> {
  if (!UUID.test(actaId)) return { ok: false, error: "Revisa los datos." };
  try {
    const url = await direccionFotoActa(await clienteServidor(), actaId);
    return url ? { ok: true, url } : { ok: false, error: "Esa acta no tiene foto." };
  } catch (e) {
    if (e instanceof ErrorFotoActa) return { ok: false, error: e.message };
    return { ok: false, error: NO_SE_PUDO };
  }
}

// ── Enlace público ────────────────────────────────────────────────────────────────────────────

/** Leer, crear, cambiar o apagar el enlace público de una colegiada (solo el moderador). */
export async function enlacePublicoAccion(
  cicloId: string,
  accion: AccionEnlace,
): Promise<ResultadoEnlace> {
  if (!UUID.test(cicloId) || !["leer", "crear", "cambiar", "apagar"].includes(accion))
    return { ok: false, codigo: "falla", error: "Revisa los datos." };
  return enlaceDelModerador(
    await clienteServidor(),
    cicloId,
    accion,
    origenPublico(await headers()),
  );
}

/** «Enviar solo al cerrar la colegiada». */
export async function envioAutomaticoAccion(encendido: boolean): Promise<{ ok: true } | Fallo> {
  return casos.envioAutomatico(await clienteServidor(), encendido);
}
