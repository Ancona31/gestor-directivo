"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import * as lecturas from "@/lib/datos/quirofano/mesa/lecturas";
import * as casos from "@/lib/datos/quirofano/mesa/operaciones";

/**
 * Acciones de lo extemporáneo, el cierre y lo impreso (P4): autorizar / no autorizar, cerrar la
 * junta, imprimir la programación oficial y leer la oficial y el acta (solo moderadores: lo decide
 * la base).
 */

type Datos<F extends (...a: never[]) => unknown> = Parameters<F>[1];

export async function autorizarAccion(d: Datos<typeof casos.autorizar>) {
  return casos.autorizar(await clienteServidor(), d);
}
export async function cerrarJuntaAccion(d: Datos<typeof casos.cerrarJunta>) {
  return casos.cerrarJunta(await clienteServidor(), d);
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
