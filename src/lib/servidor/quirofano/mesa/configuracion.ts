"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import * as lecturas from "@/lib/datos/quirofano/mesa/lecturas";
import * as casos from "@/lib/datos/quirofano/mesa/operaciones";

/**
 * Acciones de Configuración › Quirófano › Mesa y de los requisitos (P5): horarios (hospital y sala),
 * reglas, icono / apoyo / abreviatura de cada servicio y las palomitas de una cirugía (incluida la
 * donación de hemocomponentes).
 */

type Datos<F extends (...a: never[]) => unknown> = Parameters<F>[1];

export async function leerConfiguracionMesaAccion() {
  return lecturas.leerConfiguracionMesa(await clienteServidor());
}
export async function guardarHorarioAccion(d: Datos<typeof casos.guardarHorario>) {
  return casos.guardarHorario(await clienteServidor(), d);
}
export async function guardarReglasAccion(d: Datos<typeof casos.guardarReglas>) {
  return casos.guardarReglas(await clienteServidor(), d);
}
export async function guardarServicioMesaAccion(d: Datos<typeof casos.guardarServicioMesa>) {
  return casos.guardarServicioMesa(await clienteServidor(), d);
}
export async function guardarRequisitosAccion(d: Datos<typeof casos.guardarRequisitos>) {
  return casos.guardarRequisitos(await clienteServidor(), d);
}
