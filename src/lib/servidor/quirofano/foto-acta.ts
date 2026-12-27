import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Fallo } from "@/lib/datos/quirofano/acta-colegiada-operaciones";
import type { VistoYClave } from "@/lib/datos/quirofano/colegiada-enlace";
import { vistoYClaveValidos } from "@/lib/datos/quirofano/mesa/comun";
import type { Visto } from "@/lib/dominio/guardado";
import { problemaFotoActa } from "@/lib/dominio/quirofano/acta-colegiada";
import type { FotoVista } from "@/lib/dominio/quirofano/choque-acta";
import {
  descartarFotoActaSubida,
  direccionFotoActa,
  ErrorFotoActa,
  ponerFotoActaSubida,
  reservarSubidaFotoActa,
} from "@/lib/servidor/privilegiado/foto-acta";

/**
 * La foto del acta firmada, para cualquier entrada (pantalla u otro proceso): reciben el cliente de la sesión y datos
 * planos, validan y dicen qué pasó. Lo que usa la clave de servicio vive en privilegiado/foto-acta.ts.
 */

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * «Subir foto del acta firmada» (opcional; el papel sigue siendo el original), paso 1: reserva y
 * URL firmada. El archivo no pasa por aquí (una acción de servidor admite 1 MB): el navegador lo
 * sube directo a Storage y luego llama a `confirmarFotoActa` con la ficha. Si el acta ya no está como se veía, lo
 * dice sin reservar nada.
 */
export async function prepararFotoActa(
  cliente: ClienteSupabase,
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
    const r = await reservarSubidaFotoActa(cliente, actaId, mime, bytes, visto);
    return { ok: true, ...r };
  } catch (e) {
    if (e instanceof ErrorFotoActa) return { ok: false, error: e.message, choque: e.choque };
    return { ok: false, error: "No se pudo subir la foto. Vuelve a intentarlo." };
  }
}

/** Paso 2, ya subida: se confirma y se pone en el acta. */
export async function confirmarFotoActa(
  cliente: ClienteSupabase,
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
    return { ok: true, ...(await ponerFotoActaSubida(cliente, actaId, ficha, x)) };
  } catch (e) {
    if (e instanceof ErrorFotoActa) return { ok: false, error: e.message, choque: e.choque };
    return { ok: false, error: "No se pudo subir la foto. Vuelve a intentarlo." };
  }
}

/** Ya no se va a poner: su archivo se da de baja. */
export async function descartarFotoActa(
  cliente: ClienteSupabase,
  actaId: string,
  ficha: string,
): Promise<void> {
  if (!UUID.test(actaId) || typeof ficha !== "string" || ficha.length > 200) return;
  await descartarFotoActaSubida(cliente, actaId, ficha);
}

/** Dirección de 60 segundos para ver la foto del acta firmada. */
export async function verFotoActa(
  cliente: ClienteSupabase,
  actaId: string,
): Promise<{ ok: true; url: string } | Fallo> {
  if (!UUID.test(actaId)) return { ok: false, error: "Revisa los datos." };
  try {
    const url = await direccionFotoActa(cliente, actaId);
    return url ? { ok: true, url } : { ok: false, error: "Esa acta no tiene foto." };
  } catch (e) {
    if (e instanceof ErrorFotoActa) return { ok: false, error: e.message };
    return { ok: false, error: NO_SE_PUDO };
  }
}
