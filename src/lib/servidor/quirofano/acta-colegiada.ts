"use server";

import { headers } from "next/headers";
import { clienteServidor } from "@/lib/datos/servidor";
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
 */

type Fallo = { ok: false; error: string };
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
  if (!UUID.test(cicloId) || !UUID.test(clave)) return { ok: false, error: "Revisa los datos." };
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_generar_anexo", { p_ciclo: cicloId, p_clave: clave });
  if (error) {
    if (error.code === "42501") return { ok: false, error: "Solo el moderador genera el anexo." };
    if (error.code === "P0001") return { ok: false, error: `${error.message}.` };
    if (error.code === "P0002") return { ok: false, error: "Esa colegiada ya no existe." };
    return { ok: false, error: NO_SE_PUDO };
  }
  const r = data as { id: string; numero: string };
  return { ok: true, id: r.id, numero: r.numero };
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
  if (!UUID.test(actaId)) return { ok: false, error: "Revisa los datos." };
  const { error } = await (
    await clienteServidor()
  )
    .schema("app")
    .rpc("fn_quitar_foto_acta", { p_acta: actaId });
  if (error)
    return { ok: false, error: error.code === "42501" ? "Solo el moderador." : NO_SE_PUDO };
  return { ok: true };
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
  const { error } = await (
    await clienteServidor()
  )
    .schema("app")
    .rpc("fn_enlace_envio_automatico", { p_encendido: encendido === true });
  if (error)
    return { ok: false, error: error.code === "42501" ? "Solo el moderador." : NO_SE_PUDO };
  return { ok: true };
}
