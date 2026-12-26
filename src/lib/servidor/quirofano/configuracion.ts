"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import {
  leerConfiguracionQuirofano,
  leerUsoServicioHospital,
  type ConfiguracionQuirofano,
  type UsoServicioHospital,
} from "@/lib/datos/quirofano/configuracion";
import * as casos from "@/lib/datos/quirofano/configuracion-operaciones";
import {
  esId,
  type DatosServicioHospital,
  type Resultado,
} from "@/lib/datos/quirofano/configuracion-operaciones";

/**
 * Acciones de la configuración del quirófano (Q1, 0861): estreno y Servicios del hospital (las
 * salas viven en `mesa/configuracion.ts` desde S5). Solo el jefe y su
 * suplente del servicio anfitrión: lo comprueba la base, que toma la unidad de la sesión (nunca del
 * navegador). Los ids que llegan (sala, servicio del hospital, excepción) se buscan dentro de esa
 * unidad: uno ajeno es «no existe».
 *
 * Cada acción devuelve `{ ok: true, … }` o `{ ok: false, error, codigo }` con el mensaje en llano
 * (los de la base ya lo son: «La Sala 3 tiene 2 cirugías programadas; muévelas o cancélalas
 * primero.», «La abreviatura QX ya es de Jefatura de Quirófano»…). `codigo`: «sin_permiso»,
 * «conflicto» (alguien cambió lo mismo: volver a cargar), «no_existe», «datos», «repetido», «regla».
 * No refrescan la pantalla: eso lo decide quien llama.
 *
 * Aquí solo se toma el cliente de la sesión: validación, llamada a la base y mensajes viven en
 * `src/lib/datos/quirofano/configuracion-operaciones.ts`.
 */

export type {
  CodigoError,
  DatosServicioHospital,
  Resultado,
} from "@/lib/datos/quirofano/configuracion-operaciones";

// ── Lecturas ─────────────────────────────────────────────────────────────────

export async function leerConfiguracionQuirofanoAccion(): Promise<ConfiguracionQuirofano | null> {
  return leerConfiguracionQuirofano(await clienteServidor());
}

export async function usoServicioHospitalAccion(
  servicioId: string,
): Promise<UsoServicioHospital | null> {
  if (!esId(servicioId)) return null;
  return leerUsoServicioHospital(await clienteServidor(), servicioId);
}

// ── Estreno ──────────────────────────────────────────────────────────────────

/** El jefe titular estrena el quirófano de su hospital (su servicio queda de anfitrión). */
export async function estrenarQuirofanoAccion(): Promise<Resultado> {
  return casos.estrenarQuirofano(await clienteServidor());
}

// ── Servicios del hospital ───────────────────────────────────────────────────

/** Agrega (id null) o edita un servicio del hospital. Devuelve su id. */
export async function guardarServicioHospitalAccion(
  servicioId: string | null,
  datos: DatosServicioHospital,
  version: number | null,
  sinPisar?: Parameters<typeof casos.guardarServicioHospital>[4],
): Promise<Resultado<{ id: string }>> {
  return casos.guardarServicioHospital(
    await clienteServidor(),
    servicioId,
    datos,
    version,
    sinPisar,
  );
}

/** Quita (desmarca) un servicio. La base dice por qué no, si tiene salas, cirugías o personas. */
export async function quitarServicioHospitalAccion(
  servicioId: string,
  clave?: string,
): Promise<Resultado<{ cambio: boolean }>> {
  return casos.quitarServicioHospital(await clienteServidor(), servicioId, clave);
}

/** Las casillas del catálogo: lo que se marcó y desmarcó. Todo o nada. */
export async function elegirServiciosHospitalAccion(
  marcados: string[],
  sinPisar?: Parameters<typeof casos.elegirServiciosHospital>[2],
): Promise<Resultado> {
  return casos.elegirServiciosHospital(await clienteServidor(), marcados, sinPisar);
}
