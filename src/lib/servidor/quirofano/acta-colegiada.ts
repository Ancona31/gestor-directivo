"use server";

import { headers } from "next/headers";
import { clienteServidor } from "@/lib/datos/servidor";
import * as casos from "@/lib/datos/quirofano/acta-colegiada-operaciones";
import type { Fallo } from "@/lib/datos/quirofano/acta-colegiada-operaciones";
import type { VistoYClave } from "@/lib/datos/quirofano/colegiada-enlace";
import { vistoYClaveValidos } from "@/lib/datos/quirofano/mesa/comun";
import type { EnlaceVisto, FotoVista } from "@/lib/dominio/quirofano/choque-acta";
import type { Visto } from "@/lib/dominio/guardado";
import { leerActas, type Actas } from "@/lib/datos/quirofano/colegiada-directorio";
import { problemaFotoActa } from "@/lib/dominio/quirofano/acta-colegiada";
import {
  descartarFotoActaSubida,
  direccionFotoActa,
  ErrorFotoActa,
  ponerFotoActaSubida,
  reservarSubidaFotoActa,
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

/**
 * «Subir foto del acta firmada» (opcional; el papel sigue siendo el original), paso 1: reserva y
 * URL firmada. El archivo no pasa por aquí (una acción de servidor admite 1 MB): el navegador lo
 * sube directo a Storage y luego llama a `confirmarFotoActaAccion` con la ficha. Si el acta ya no está como se veía, lo
 * dice sin reservar nada.
 */
export async function prepararFotoActaAccion(
  actaId: string,
  mime: string,
  bytes: number,
  visto?: Visto<FotoVista>,
): Promise<{ ok: true; ficha: string; urlFirmada: string } | Fallo> {
  if (!UUID.test(actaId) || !Number.isInteger(bytes) || !vistoYClaveValidos({ visto }))
    return { ok: false, error: "Elige la foto." };
  const problema = problemaFotoActa(mime, bytes);
  if (problema) return { ok: false, error: problema };
  try {
    const r = await reservarSubidaFotoActa(await clienteServidor(), actaId, mime, bytes, visto);
    return { ok: true, ...r };
  } catch (e) {
    if (e instanceof ErrorFotoActa) return { ok: false, error: e.message, choque: e.choque };
    return { ok: false, error: "No se pudo subir la foto. Vuelve a intentarlo." };
  }
}

/** Paso 2, ya subida: se confirma y se pone en el acta. */
export async function confirmarFotoActaAccion(
  actaId: string,
  ficha: string,
  x: VistoYClave<FotoVista> = {},
): Promise<{ ok: true; subidaEn: string; por: string } | Fallo> {
  if (
    !UUID.test(actaId) ||
    typeof ficha !== "string" ||
    ficha.length > 200 ||
    !vistoYClaveValidos(x)
  )
    return { ok: false, error: NO_SE_PUDO };
  try {
    return { ok: true, ...(await ponerFotoActaSubida(await clienteServidor(), actaId, ficha, x)) };
  } catch (e) {
    if (e instanceof ErrorFotoActa) return { ok: false, error: e.message, choque: e.choque };
    return { ok: false, error: "No se pudo subir la foto. Vuelve a intentarlo." };
  }
}

/** Ya no se va a poner: su archivo se da de baja. */
export async function descartarFotoActaAccion(actaId: string, ficha: string): Promise<void> {
  if (!UUID.test(actaId) || typeof ficha !== "string" || ficha.length > 200) return;
  await descartarFotoActaSubida(await clienteServidor(), actaId, ficha);
}

export async function quitarFotoActaAccion(
  actaId: string,
  x: VistoYClave<FotoVista> = {},
): Promise<{ ok: true } | Fallo> {
  return casos.quitarFotoActa(await clienteServidor(), actaId, x);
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
  x: VistoYClave<EnlaceVisto> = {},
): Promise<ResultadoEnlace> {
  if (
    !UUID.test(cicloId) ||
    !["leer", "crear", "cambiar", "apagar"].includes(accion) ||
    !vistoYClaveValidos(x)
  )
    return { ok: false, codigo: "falla", error: "Revisa los datos." };
  return enlaceDelModerador(
    await clienteServidor(),
    cicloId,
    accion,
    origenPublico(await headers()),
    x,
  );
}

/** «Enviar solo al cerrar la colegiada». */
export async function envioAutomaticoAccion(encendido: boolean): Promise<{ ok: true } | Fallo> {
  return casos.envioAutomatico(await clienteServidor(), encendido);
}
