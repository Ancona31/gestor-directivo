"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import {
  leerConfiguracionQuirofano,
  leerCirugiasFuturasEnSala,
  leerUsoServicioHospital,
  type ConfiguracionQuirofano,
  type UsoServicioHospital,
} from "@/lib/datos/quirofano/configuracion";
import * as casos from "@/lib/datos/quirofano/configuracion-operaciones";
import {
  esId,
  type DatosExcepcion,
  type DatosSala,
  type DatosServicioHospital,
  type Resultado,
} from "@/lib/datos/quirofano/configuracion-operaciones";
import type { TurnoQuirurgico } from "@/lib/dominio/quirofano/tiempo";
import type { CasillaSemana } from "@/lib/dominio/quirofano/tramos";

/**
 * Acciones de Configuración › Salas y turnos y Servicios del quirófano (Q1, 0861). Solo el jefe y su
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
  DatosExcepcion,
  DatosSala,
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

export async function cirugiasFuturasEnSalaAccion(salaId: string): Promise<number | null> {
  if (!esId(salaId)) return null;
  return leerCirugiasFuturasEnSala(await clienteServidor(), salaId);
}

// ── Estreno, turnos y preparación ────────────────────────────────────────────

/** El jefe titular estrena el quirófano de su hospital (su servicio queda de anfitrión). */
export async function estrenarQuirofanoAccion(): Promise<Resultado> {
  return casos.estrenarQuirofano(await clienteServidor());
}

/**
 * Turnos (solo los que cambian) y preparación de sala (null: no cambia). `version`: la de
 * `ConfiguracionQuirofano.version`. Devuelve la nueva.
 */
export async function guardarTurnosAccion(
  turnos: Partial<Record<TurnoQuirurgico, { inicio: string; fin: string }>>,
  preparacionMin: number | null,
  version: number | null,
): Promise<Resultado<{ version: number }>> {
  return casos.guardarTurnos(await clienteServidor(), turnos, preparacionMin, version);
}

// ── Servicios del hospital ───────────────────────────────────────────────────

/** Agrega (id null) o edita un servicio del hospital. Devuelve su id. */
export async function guardarServicioHospitalAccion(
  servicioId: string | null,
  datos: DatosServicioHospital,
  version: number | null,
): Promise<Resultado<{ id: string }>> {
  return casos.guardarServicioHospital(await clienteServidor(), servicioId, datos, version);
}

/** Quita (desmarca) un servicio. La base dice por qué no, si tiene salas, cirugías o personas. */
export async function quitarServicioHospitalAccion(servicioId: string): Promise<Resultado> {
  return casos.quitarServicioHospital(await clienteServidor(), servicioId);
}

/** Las casillas del catálogo: quedan marcados exactamente estos. Todo o nada. */
export async function elegirServiciosHospitalAccion(marcados: string[]): Promise<Resultado> {
  return casos.elegirServiciosHospital(await clienteServidor(), marcados);
}

// ── Salas ────────────────────────────────────────────────────────────────────

/**
 * Agrega (id null: «Sala N» si no trae nombre, matutino y vespertino, fin de semana, colegiada para
 * todos) o edita una sala. Volverse fija llena su semana tipo y apaga «ofrecer los huecos»; quitar
 * un servicio de la lista pasa sus casillas a «Colegiada» (ver `tramos.ts`). Devuelve su id.
 */
export async function guardarSalaAccion(
  salaId: string | null,
  datos: DatosSala,
  version: number | null,
): Promise<Resultado<{ id: string }>> {
  return casos.guardarSala(await clienteServidor(), salaId, datos, version);
}

/** Quita la sala (desaparece de todo). Con cirugías programadas a futuro no se puede. */
export async function quitarSalaAccion(salaId: string): Promise<Resultado> {
  return casos.quitarSala(await clienteServidor(), salaId);
}

/** Casillas de la semana tipo (solo las que cambian). Devuelve la nueva versión de la sala. */
export async function guardarSemanaTipoAccion(
  salaId: string,
  casillas: CasillaSemana[],
  version: number | null,
): Promise<Resultado<{ version: number }>> {
  return casos.guardarSemanaTipo(await clienteServidor(), salaId, casillas, version);
}

/**
 * Excepción por fecha (de hoy en adelante; reemplaza la del mismo tramo). Devuelve su id y cuántas
 * cirugías hay ya programadas en ese tramo (no se mueven solas: es para el aviso).
 */
export async function guardarExcepcionAccion(
  salaId: string,
  d: DatosExcepcion,
): Promise<Resultado<{ id: string; cirugias: number }>> {
  return casos.guardarExcepcion(await clienteServidor(), salaId, d);
}

export async function anularExcepcionAccion(excepcionId: string): Promise<Resultado> {
  return casos.anularExcepcion(await clienteServidor(), excepcionId);
}
