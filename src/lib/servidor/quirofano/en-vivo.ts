"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import {
  leerCanalQuirofano,
  leerPacientesEnQuirofano,
  leerVersionQuirofano,
} from "@/lib/datos/quirofano/en-vivo";
import type { PacienteEnQuirofano } from "@/lib/en-vivo/filtro-quirofano";
import type { CanalEnVivo } from "@/lib/en-vivo/tipos";

/**
 * Quirófano en vivo (0851): lo que el navegador necesita para oír los cambios de SU unidad.
 *
 *  - `canalQuirofanoAccion`: el tema privado `quirofano:<unidad>` (lo decide la base con la sesión:
 *    `app.quirofano_canal()`) y el token de la sesión de quien mira, para que Realtime lo autorice
 *    con SU sesión. Proveedor, kiosko o sin sesión: null.
 *  - `versionQuirofanoAccion`: la huella de lo que se ve entre dos fechas (`app.quirofano_version`,
 *    a lo más 62 días). La pantalla la compara al suscribirse, al volver a la pestaña y, sin canal,
 *    en el sondeo de respaldo.
 *  - `pacientesEnQuirofanoAccion`: de los internamientos que cambiaron en Piso, cuáles pueden salir en
 *    una pantalla de Quirófano (la RLS decide cuáles se ven).
 *
 * La unidad nunca viene del cliente. Ninguna escribe nada. Aquí solo se toma el cliente de la
 * sesión; la llamada vive en `src/lib/datos/quirofano/en-vivo.ts`.
 */
export async function canalQuirofanoAccion(): Promise<CanalEnVivo | null> {
  try {
    return await leerCanalQuirofano(await clienteServidor());
  } catch {
    return null;
  }
}

export async function versionQuirofanoAccion(desde: string, hasta: string): Promise<string | null> {
  try {
    return await leerVersionQuirofano(await clienteServidor(), desde, hasta);
  } catch {
    return null;
  }
}

export async function pacientesEnQuirofanoAccion(
  estancias: string[],
): Promise<PacienteEnQuirofano[] | null> {
  try {
    return await leerPacientesEnQuirofano(await clienteServidor(), estancias);
  } catch {
    return null;
  }
}
