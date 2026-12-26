"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import * as lecturas from "@/lib/datos/quirofano/mesa/lecturas";
import * as configuracion from "@/lib/datos/quirofano/mesa/configuracion";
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

// P5: salas (días × turnos y servicios), servicios de apoyo nuevos y palomitas con protocolo.
export async function leerConfiguracionCompletaAccion() {
  const cliente = await clienteServidor();
  const [config, salas] = await Promise.all([
    lecturas.leerConfiguracionMesa(cliente),
    configuracion.leerSalasMesa(cliente),
  ]);
  return { config, salas };
}
export async function guardarDiasSalaAccion(d: Datos<typeof configuracion.guardarDiasSala>) {
  return configuracion.guardarDiasSala(await clienteServidor(), d);
}
export async function guardarPermitidosAccion(d: Datos<typeof configuracion.guardarPermitidos>) {
  return configuracion.guardarPermitidos(await clienteServidor(), d);
}
export async function devolverTramosAccion(d: Datos<typeof configuracion.devolverTramos>) {
  return configuracion.devolverTramos(await clienteServidor(), d);
}
export async function agregarApoyoAccion(d: Datos<typeof configuracion.agregarApoyo>) {
  return configuracion.agregarApoyo(await clienteServidor(), d);
}
export async function palomearRequisitosAccion(d: Datos<typeof configuracion.palomearRequisitos>) {
  return configuracion.palomearRequisitos(await clienteServidor(), d);
}

// S5 · Salas y horario: agregar, renombrar, quitar y «Deshacer» de quitar.
export async function agregarSalaAccion(d?: Datos<typeof configuracion.agregarSala>) {
  return configuracion.agregarSala(await clienteServidor(), d);
}
export async function renombrarSalaAccion(d: Datos<typeof configuracion.renombrarSala>) {
  return configuracion.renombrarSala(await clienteServidor(), d);
}
export async function quitarSalaAccion(d: Datos<typeof configuracion.quitarSala>) {
  return configuracion.quitarSala(await clienteServidor(), d);
}
export async function restaurarSalaAccion(d: Datos<typeof configuracion.restaurarSala>) {
  return configuracion.restaurarSala(await clienteServidor(), d);
}
