"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import * as casos from "@/lib/datos/agenda";
import * as captura from "@/lib/datos/agenda-captura";
import {
  comprobarJefe,
  type Resultado,
  type Salida,
  type SesionJefe,
} from "@/lib/datos/jefatura/comun";
import { clienteServidor } from "@/lib/datos/servidor";

/**
 * Acciones de la agenda del servicio: arman la sesión del jefe con las cookies, llaman al caso de uso
 * de `src/lib/datos/agenda.ts` o `agenda-captura.ts` y refrescan cuando él lo pide. Quién puede lo
 * decide la base (el jefe o su suplente, con el servicio de la sesión).
 */

type Resto<F> = F extends (s: SesionJefe, ...a: infer A) => unknown ? A : never;

async function conJefe<T>(caso: (s: SesionJefe) => Promise<Salida<T>>): Promise<Resultado<T>> {
  const s = await comprobarJefe(await clienteServidor());
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
  const r = await caso(s);
  if (r.refrescar) refresh();
  return r.resultado;
}

// ── Leer para la hoja ────────────────────────────────────────────────────────────────────────────

export async function leerParaCapturar() {
  const s = await comprobarJefe(await clienteServidor());
  if (!s || s === SIN_COMPROBAR) return null;
  return captura.leerParaCapturar(s);
}
export async function leerMeses(meses: string[]) {
  return captura.leerMeses(await clienteServidor(), meses);
}

// ── Ausencias y suplentes ────────────────────────────────────────────────────────────────────────

export async function crearAusencia(...a: Resto<typeof casos.crearAusencia>) {
  return conJefe((s) => casos.crearAusencia(s, ...a));
}
export async function deshacerAusenciaNueva(...a: Resto<typeof captura.deshacerAusenciaNueva>) {
  return conJefe((s) => captura.deshacerAusenciaNueva(s, ...a));
}
export async function cambiarAusencia(...a: Resto<typeof casos.cambiarAusencia>) {
  return conJefe((s) => casos.cambiarAusencia(s, ...a));
}
/** Contesta lo que necesita `regresarAusencia` para deshacer. */
export async function quitarAusencia(...a: Resto<typeof casos.quitarAusencia>) {
  return conJefe((s) => casos.quitarAusencia(s, ...a));
}
export async function regresarAusencia(...a: Resto<typeof casos.regresarAusencia>) {
  return conJefe((s) => casos.regresarAusencia(s, ...a));
}
export async function ponerSuplenteDeGuardia(...a: Resto<typeof casos.ponerSuplenteDeGuardia>) {
  return conJefe((s) => casos.ponerSuplenteDeGuardia(s, ...a));
}

// ── Eventos, festivos y fechas sin vacaciones ────────────────────────────────────────────────────

export async function crearEvento(...a: Resto<typeof casos.crearEvento>) {
  return conJefe((s) => casos.crearEvento(s, ...a));
}
export async function cambiarEvento(...a: Resto<typeof casos.cambiarEvento>) {
  return conJefe((s) => casos.cambiarEvento(s, ...a));
}
export async function cambiarUnDia(...a: Resto<typeof casos.cambiarUnDia>) {
  return conJefe((s) => casos.cambiarUnDia(s, ...a));
}
export async function quitarEvento(...a: Resto<typeof casos.quitarEvento>) {
  return conJefe((s) => casos.quitarEvento(s, ...a));
}
export async function regresarEvento(...a: Resto<typeof casos.regresarEvento>) {
  return conJefe((s) => casos.regresarEvento(s, ...a));
}
export async function marcarSinVacaciones(...a: Resto<typeof casos.marcarSinVacaciones>) {
  return conJefe((s) => casos.marcarSinVacaciones(s, ...a));
}
export async function quitarSinVacaciones(...a: Resto<typeof casos.quitarSinVacaciones>) {
  return conJefe((s) => casos.quitarSinVacaciones(s, ...a));
}
export async function cambiarFestivo(...a: Resto<typeof captura.cambiarFestivo>) {
  return conJefe((s) => captura.cambiarFestivo(s, ...a));
}

export async function decidirR1(...a: Resto<typeof casos.decidirR1>) {
  return conJefe((s) => casos.decidirR1(s, ...a));
}

// ── Cirugías del ausente ─────────────────────────────────────────────────────────────────────────

export async function pasarCirugia(...a: Resto<typeof captura.pasarCirugia>) {
  return conJefe((s) => captura.pasarCirugia(s, ...a));
}
export async function cambiarCirugiaDeDia(...a: Resto<typeof captura.cambiarCirugiaDeDia>) {
  return conJefe((s) => captura.cambiarCirugiaDeDia(s, ...a));
}
export async function regresarCirugiaDeDia(...a: Resto<typeof captura.regresarCirugiaDeDia>) {
  return conJefe((s) => captura.regresarCirugiaDeDia(s, ...a));
}
