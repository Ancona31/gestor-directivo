"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import * as casos from "@/lib/datos/quirofano/mesa/oficial";

/**
 * Acciones de la programación oficial. Solo toman el cliente de la sesión; que sea moderador y de
 * qué hospital lo decide la base. No refrescan: lo hace la pantalla.
 */
type Datos<F extends (...a: never[]) => unknown> = Parameters<F>[1];

export async function leerOficialAccion(d: Datos<typeof casos.leerOficial>) {
  return casos.leerOficial(await clienteServidor(), d);
}
export async function liberarOficialAccion(d: Datos<typeof casos.liberarOficial>) {
  return casos.liberarOficial(await clienteServidor(), d);
}
export async function sacarVersionOficialAccion(d: Datos<typeof casos.sacarVersionOficial>) {
  return casos.sacarVersionOficial(await clienteServidor(), d);
}
export async function ponerAnestesiologoAccion(d: Datos<typeof casos.ponerAnestesiologo>) {
  return casos.ponerAnestesiologo(await clienteServidor(), d);
}
export async function ponerProcedenciaAccion(d: Datos<typeof casos.ponerProcedencia>) {
  return casos.ponerProcedencia(await clienteServidor(), d);
}
