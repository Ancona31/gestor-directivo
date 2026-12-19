"use server";

import { headers } from "next/headers";
import { clienteServidor } from "@/lib/datos/servidor";
import { origenPublico } from "@/lib/servidor/origen";
import { leerPanelPersonas } from "@/lib/datos/quirofano/colegiada-directorio";
import * as lecturas from "@/lib/datos/quirofano/mesa/lecturas";
import * as junta from "@/lib/datos/quirofano/mesa/junta";
import * as casos from "@/lib/datos/quirofano/mesa/operaciones";

/**
 * Acciones de la junta en la mesa (P3: presentes, compromisos y revisión de la junta pasada). Solo
 * obtienen el cliente de la sesión; las reglas están en la base. «Agregar persona nueva» reutiliza
 * `agregarPersonasAccion` (personas-colegiada.ts, la alta de siempre de la colegiada, con su código
 * de Acceso) y luego `marcarPresenteAccion` con origen «alta_en_junta».
 */

type Datos<F extends (...a: never[]) => unknown> = Parameters<F>[1];

export async function leerPresentesAccion(d: Datos<typeof lecturas.leerPresentesMesa>) {
  return lecturas.leerPresentesMesa(await clienteServidor(), d);
}
export async function leerCompromisosAccion(d: Datos<typeof lecturas.leerCompromisosMesa>) {
  return lecturas.leerCompromisosMesa(await clienteServidor(), d);
}
export async function leerCompromisosJuntaAccion(d: Datos<typeof junta.leerCompromisosJunta>) {
  return junta.leerCompromisosJunta(await clienteServidor(), d);
}
export async function leerJuntaPasadaAccion(d: Datos<typeof junta.leerJuntaPasada>) {
  return junta.leerJuntaPasada(await clienteServidor(), d);
}
/**
 * El directorio de la colegiada y los datos de la hoja de códigos de Acceso (hospital y su dirección
 * fija), para «Agregar del directorio», «Agregar persona nueva» y la persona de un compromiso. Solo
 * el moderador (nulo para los demás). El origen es la dirección pública de la app (la misma con que
 * Acceso imprime la hoja), para que el QR del alta abra en el teléfono de la persona.
 */
export async function leerDirectorioJuntaAccion() {
  const origen = origenPublico(await headers());
  return leerPanelPersonas(await clienteServidor(), origen).catch(() => null);
}
export async function marcarPresenteAccion(d: Datos<typeof casos.marcarPresente>) {
  return casos.marcarPresente(await clienteServidor(), d);
}
export async function servicioOtroAccion(d: Datos<typeof junta.servicioOtro>) {
  return junta.servicioOtro(await clienteServidor(), d);
}
export async function guardarCompromisoAccion(d: Datos<typeof casos.guardarCompromiso>) {
  return casos.guardarCompromiso(await clienteServidor(), d);
}
export async function revisarCompromisoAccion(d: Datos<typeof casos.revisarCompromiso>) {
  return casos.revisarCompromiso(await clienteServidor(), d);
}
export async function anularCompromisoAccion(d: Datos<typeof junta.anularCompromiso>) {
  return junta.anularCompromiso(await clienteServidor(), d);
}
