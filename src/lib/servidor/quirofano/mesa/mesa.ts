"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import * as lecturas from "@/lib/datos/quirofano/mesa/lecturas";
import * as casos from "@/lib/datos/quirofano/mesa/operaciones";

/**
 * Acciones de la mesa de la colegiada (P1: apartar, mover, liberar, duración, propuestas, «Pedir
 * este lugar», lote y lecturas para refrescar). Solo obtienen el cliente de la sesión: forma,
 * llamada y mensajes viven en `src/lib/datos/quirofano/mesa/`; quién puede qué lo decide la base.
 * No refrescan: la pantalla pide datos frescos (y el canal `quirofano:<unidad>` avisa a las demás).
 */

type Datos<F extends (...a: never[]) => unknown> = Parameters<F>[1];

export async function leerMesaSemanaAccion(d: Datos<typeof lecturas.leerMesaSemana>) {
  return lecturas.leerMesaSemana(await clienteServidor(), d);
}
export async function leerMesaMesAccion(d: Datos<typeof lecturas.leerMesaMes>) {
  return lecturas.leerMesaMes(await clienteServidor(), d);
}
export async function leerCirugiasMesaAccion(d: Datos<typeof lecturas.leerCirugiasMesa>) {
  return lecturas.leerCirugiasMesa(await clienteServidor(), d);
}
export async function leerColaMesaAccion(d: Datos<typeof lecturas.leerColaMesa>) {
  return lecturas.leerColaMesa(await clienteServidor(), d);
}
export async function leerBandejaMesaAccion() {
  return lecturas.leerBandejaMesa(await clienteServidor());
}
export async function apartarAccion(d: Datos<typeof casos.apartar>) {
  return casos.apartar(await clienteServidor(), d);
}
export async function completarCodigoAccion(d: Datos<typeof casos.completarCodigo>) {
  return casos.completarCodigo(await clienteServidor(), d);
}
export async function corregirProcedimientoAccion(d: Datos<typeof casos.corregirProcedimiento>) {
  return casos.corregirProcedimiento(await clienteServidor(), d);
}
export async function apartarLoteAccion(d: Datos<typeof casos.apartarLote>) {
  return casos.apartarLote(await clienteServidor(), d);
}
export async function moverAccion(d: Datos<typeof casos.mover>) {
  return casos.mover(await clienteServidor(), d);
}
export async function liberarAccion(d: Datos<typeof casos.liberar>) {
  return casos.liberar(await clienteServidor(), d);
}
export async function cambiarDuracionAccion(d: Datos<typeof casos.cambiarDuracion>) {
  return casos.cambiarDuracion(await clienteServidor(), d);
}
export async function responderPropuestaAccion(d: Datos<typeof casos.responderPropuesta>) {
  return casos.responderPropuesta(await clienteServidor(), d);
}
export async function decidirDesacuerdoAccion(d: Datos<typeof casos.decidirDesacuerdo>) {
  return casos.decidirDesacuerdo(await clienteServidor(), d);
}
export async function decidirNoListoAccion(d: Datos<typeof casos.decidirNoListo>) {
  return casos.decidirNoListo(await clienteServidor(), d);
}
export async function pedirLugarAccion(d: Datos<typeof casos.pedirLugar>) {
  return casos.pedirLugar(await clienteServidor(), d);
}
export async function responderPeticionAccion(d: Datos<typeof casos.responderPeticion>) {
  return casos.responderPeticion(await clienteServidor(), d);
}
export async function adelantarAccion(d: Datos<typeof casos.adelantar>) {
  return casos.adelantar(await clienteServidor(), d);
}
export async function subirAColegiadaAccion(d: Datos<typeof casos.subirAColegiada>) {
  return casos.subirAColegiada(await clienteServidor(), d);
}
export async function llegueAccion(d: Datos<typeof casos.llegue>) {
  return casos.llegue(await clienteServidor(), d);
}
