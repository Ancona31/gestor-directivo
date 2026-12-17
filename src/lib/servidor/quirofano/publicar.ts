"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import {
  publicarDia,
  type ResultadoPublicarAccion,
} from "@/lib/datos/quirofano/publicacion-operaciones";

/**
 * Publicar la programación de un día (Q3A, `app.fn_publicar_dia`). Solo el jefe y su suplente: lo
 * comprueba la base, que toma el servicio y la unidad de la sesión. Publicar otra vez sin cambios
 * no crea versión nueva (`nueva: false`). No refresca la pantalla.
 *
 * Aquí solo se toma el cliente de la sesión: validación, llamada a la base y mensajes viven en
 * `src/lib/datos/quirofano/publicacion-operaciones.ts`.
 */
export type { ResultadoPublicarAccion } from "@/lib/datos/quirofano/publicacion-operaciones";

export async function publicarDiaAccion(fecha: string): Promise<ResultadoPublicarAccion> {
  return publicarDia(await clienteServidor(), fecha);
}
