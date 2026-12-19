"use server";

import { headers } from "next/headers";
import { clienteServidor } from "@/lib/datos/servidor";
import { origenPublico } from "@/lib/servidor/origen";
import { trasCerrarColegiada } from "@/lib/servidor/quirofano/envio-enlace";
import * as avisos from "@/lib/datos/quirofano/mesa/avisos";
import * as lecturas from "@/lib/datos/quirofano/mesa/lecturas";
import * as casos from "@/lib/datos/quirofano/mesa/operaciones";

/**
 * Acciones de lo extemporáneo, el cierre y lo impreso (P4): autorizar / no autorizar, liberar
 * después del cierre, la bandeja «Por autorizar», los avisos de la mesa, cerrar la junta, imprimir
 * la programación oficial y leer la oficial y el acta. Solo obtienen el cliente de la sesión: quién
 * puede qué lo decide la base (moderadores para autorizar, la oficial y el acta).
 */

type Datos<F extends (...a: never[]) => unknown> = Parameters<F>[1];

export async function autorizarAccion(d: Datos<typeof casos.autorizar>) {
  return casos.autorizar(await clienteServidor(), d);
}
export async function liberarExtemporaneoAccion(d: Datos<typeof casos.liberar>) {
  return casos.liberar(await clienteServidor(), d);
}
export async function leerPorAutorizarAccion() {
  return (await lecturas.leerBandejaMesa(await clienteServidor())).porAutorizar;
}
export async function leerAvisosMesaAccion() {
  return avisos.leerAvisosMesa(await clienteServidor());
}
export async function marcarAvisosMesaAccion(d: Datos<typeof avisos.marcarAvisosMesa>) {
  return avisos.marcarAvisosMesa(await clienteServidor(), d);
}
/**
 * Cerrar la junta y, como el cierre desde el encabezado del ciclo (colegiada.ts), dejar creado el
 * enlace público del ciclo con su envío encargado (si el moderador no lo apagó). El enlace nunca
 * tumba el cierre.
 */
export async function cerrarJuntaAccion(d: Datos<typeof casos.cerrarJunta>) {
  const cliente = await clienteServidor();
  const r = await casos.cerrarJunta(cliente, d);
  if (r.ok) await trasCerrarColegiada(cliente, d.cicloId, origenPublico(await headers()));
  return r;
}
export async function imprimirOficialAccion(d: Datos<typeof casos.imprimirOficial>) {
  return casos.imprimirOficial(await clienteServidor(), d);
}
export async function leerOficialAccion(d: Datos<typeof lecturas.leerOficialMesa>) {
  return lecturas.leerOficialMesa(await clienteServidor(), d);
}
export async function leerActaAccion(d: Datos<typeof lecturas.leerActaMesa>) {
  return lecturas.leerActaMesa(await clienteServidor(), d);
}
