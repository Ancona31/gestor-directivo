"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import * as lecturas from "@/lib/datos/quirofano/mi-servicio/lecturas";
import * as casos from "@/lib/datos/quirofano/mi-servicio/operaciones";
import { leerPeriodoMs, releerMiServicio, releerMs } from "@/lib/datos/quirofano/mi-servicio/carga";

/**
 * Acciones de «Mi servicio» por bloques (S0, para S1–S5). Solo obtienen el cliente de la sesión:
 * forma, llamada y mensajes viven en `src/lib/datos/quirofano/mi-servicio/`; quién puede qué lo decide
 * la base. No refrescan: la pantalla pide datos frescos (y el canal `quirofano:<unidad>` avisa a las
 * demás).
 */

type Datos<F extends (...a: never[]) => unknown> = Parameters<F>[1];

/** Pasar de semana o de mes en computadora: solo esa semana o solo ese mes. */
export async function leerPeriodoMsAccion(d: Datos<typeof leerPeriodoMs>) {
  return leerPeriodoMs(await clienteServidor(), d);
}
/** Tras guardar en computadora: lo que pudo cambiar en el tablero, en un solo viaje al servidor. */
export async function releerMsAccion(d: Datos<typeof releerMs>) {
  return releerMs(await clienteServidor(), d);
}
export async function leerMiServicioSemanaAccion(d: Datos<typeof lecturas.leerMiServicioSemana>) {
  return lecturas.leerMiServicioSemana(await clienteServidor(), d);
}
export async function leerMiServicioMesAccion(d: Datos<typeof lecturas.leerMiServicioMes>) {
  return lecturas.leerMiServicioMes(await clienteServidor(), d);
}
export async function leerColaMiServicioAccion() {
  return lecturas.leerColaMiServicio(await clienteServidor());
}
export async function leerColaMiServicioAccion() {
  return lecturas.leerColaMiServicio(await clienteServidor());
}
export async function releerMiServicioAccion(d: Datos<typeof releerMiServicio>) {
  return releerMiServicio(await clienteServidor(), d);
}
export async function ordenarColaMsAccion(d: Datos<typeof casos.ordenarCola>) {
  return casos.ordenarCola(await clienteServidor(), d);
}
export async function programarMsAccion(d: Datos<typeof casos.programar>) {
  return casos.programar(await clienteServidor(), d);
}
export async function moverMsAccion(d: Datos<typeof casos.mover>) {
  return casos.mover(await clienteServidor(), d);
}
export async function ordenarTurnoMsAccion(d: Datos<typeof casos.ordenarTurno>) {
  return casos.ordenarTurno(await clienteServidor(), d);
}
export async function desprogramarMsAccion(d: Datos<typeof casos.desprogramar>) {
  return casos.desprogramar(await clienteServidor(), d);
}
export async function cambiarDuracionMsAccion(d: Datos<typeof casos.cambiarDuracion>) {
  return casos.cambiarDuracion(await clienteServidor(), d);
}
export async function guardarDatosMsAccion(d: Datos<typeof casos.guardarDatos>) {
  return casos.guardarDatos(await clienteServidor(), d);
}
export async function reprogramarMsAccion(d: Datos<typeof casos.reprogramar>) {
  return casos.reprogramar(await clienteServidor(), d);
}
export async function prestarMsAccion(d: Datos<typeof casos.prestar>) {
  return casos.prestar(await clienteServidor(), d);
}
export async function recuperarMsAccion(d: Datos<typeof casos.recuperar>) {
  return casos.recuperar(await clienteServidor(), d);
}
export async function ofrecerMsAccion(d: Datos<typeof casos.ofrecer>) {
  return casos.ofrecer(await clienteServidor(), d);
}
export async function cerrarFechaMsAccion(d: Datos<typeof casos.cerrarFecha>) {
  return casos.cerrarFecha(await clienteServidor(), d);
}
export async function quitarCierreMsAccion(d: Datos<typeof casos.quitarCierre>) {
  return casos.quitarCierre(await clienteServidor(), d);
}
