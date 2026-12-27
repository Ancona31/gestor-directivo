"use server";

import { refresh } from "next/cache";
import { clienteServidor } from "@/lib/datos/servidor";
import * as casos from "@/lib/datos/quirofano/festivos-operaciones";
import type { Hecho, SinPisar } from "@/lib/datos/quirofano/festivos-operaciones";

/**
 * Acciones de festivos de Quirófano (0870), para la pantalla de configuración (Q1P). Solo el jefe
 * y su suplente del servicio anfitrión: la base lo comprueba y toma la unidad de la sesión, nunca
 * del navegador. Un festivo no bloquea programar: solo se marca y se pregunta.
 *
 *  - quitarFestivo(fecha, version?)            apaga uno de fábrica.
 *  - agregarFestivo(fecha, nombre, version?)   un día nuevo, o el nombre de uno de fábrica.
 *  - anularCambioFestivo(id, version)          vuelve lo de fábrica (o apaga un agregado).
 * `version` es la del cambio vigente en esa fecha, si lo hay; si alguien más lo cambió, avisa. `sinPisar`: cómo se veía ese
 * día (con él, la base dice qué hay ahora, quién y cuándo) y la clave contra repetidos.
 *
 * Aquí solo se toma el cliente de la sesión y se refresca si salió bien: validación, llamada a la
 * base y mensajes viven en `src/lib/datos/quirofano/festivos-operaciones.ts`.
 */

export async function quitarFestivo(
  fecha: string,
  versionActual?: number | null,
  sinPisar?: SinPisar,
): Promise<Hecho> {
  const r = await casos.quitarFestivo(await clienteServidor(), fecha, versionActual, sinPisar);
  if (r.ok) refresh();
  return r;
}

export async function agregarFestivo(
  fecha: string,
  nombre: string,
  versionActual?: number | null,
  sinPisar?: SinPisar,
): Promise<Hecho> {
  const r = await casos.agregarFestivo(
    await clienteServidor(),
    fecha,
    nombre,
    versionActual,
    sinPisar,
  );
  if (r.ok) refresh();
  return r;
}

export async function anularCambioFestivo(
  id: string,
  versionActual: number,
  sinPisar?: SinPisar,
): Promise<Hecho> {
  const r = await casos.anularCambioFestivo(await clienteServidor(), id, versionActual, sinPisar);
  if (r.ok) refresh();
  return r;
}
