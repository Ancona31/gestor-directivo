"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import * as casos from "@/lib/datos/quirofano/acta-colegiada-operaciones";
import type { Fallo } from "@/lib/datos/quirofano/acta-colegiada-operaciones";
import type { VistoYClave } from "@/lib/datos/quirofano/colegiada-enlace";
import type { FotoVista } from "@/lib/dominio/quirofano/choque-acta";
import type { Visto } from "@/lib/dominio/guardado";
import { leerActas, type Actas } from "@/lib/datos/quirofano/colegiada-directorio";
import * as foto from "@/lib/servidor/quirofano/foto-acta";

/**
 * Acciones del acta de la colegiada (E4C, 0992) y «Enviar solo al cerrar» (0993); las del enlace público están
 * en colegiada/enlace-dia-acciones.ts. La sesión manda: la base comprueba al moderador (o a quien ve la
 * colegiada) y que el ciclo o el acta son de SU unidad. Ningún id llega a la clave de servicio sin pasar
 * antes por la sesión (privilegiado/foto-acta.ts).
 *
 * El anexo, quitar la foto y el envío automático viven en
 * `src/lib/datos/quirofano/acta-colegiada-operaciones.ts`; la foto, en
 * `foto-acta.ts`. Aquí solo se les pasa el cliente de la sesión.
 */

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

/** «Subir foto del acta firmada», paso 1: reserva y URL firmada (`foto-acta.ts`). */
export async function prepararFotoActaAccion(
  actaId: string,
  mime: string,
  bytes: number,
  visto?: Visto<FotoVista>,
): Promise<{ ok: true; ficha: string; urlFirmada: string } | Fallo> {
  return foto.prepararFotoActa(await clienteServidor(), actaId, mime, bytes, visto);
}

/** Paso 2, con el archivo ya en Storage: la pone en el acta. */
export async function confirmarFotoActaAccion(
  actaId: string,
  ficha: string,
  x: VistoYClave<FotoVista> = {},
): Promise<{ ok: true; subidaEn: string; por: string } | Fallo> {
  return foto.confirmarFotoActa(await clienteServidor(), actaId, ficha, x);
}

/** Ya no se va a poner: su archivo se da de baja. */
export async function descartarFotoActaAccion(actaId: string, ficha: string): Promise<void> {
  await foto.descartarFotoActa(await clienteServidor(), actaId, ficha);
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
  return foto.verFotoActa(await clienteServidor(), actaId);
}

// ── Enlace público ────────────────────────────────────────────────────────────────────────────

/** «Enviar solo al cerrar la colegiada». */
export async function envioAutomaticoAccion(encendido: boolean): Promise<{ ok: true } | Fallo> {
  return casos.envioAutomatico(await clienteServidor(), encendido);
}
