"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { darPorEntregada, ErrorCenso, pedirEntrega } from "@/lib/datos/censo";
import { capturaConNombre, type ClienteDeCaptura } from "@/lib/datos/censo/exigir-captura";
import type { Resultado } from "./acciones";

/**
 * La guardia que no se ha entregado (0581, 0582), desde Resumen de piso y el tablero del jefe:
 * «Dar por entregada» y «Pedir que la entreguen». Corren con la sesión de quien toca; la base
 * decide el papel (solo el jefe o su suplente), el servicio y el relevo. Del cliente solo llegan
 * la clave del toque y, al pedirla, el texto.
 */

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
const SIN_RED = "No se pudo guardar. Revisa la conexión y vuelve a intentarlo.";

async function hacer<T>(accion: (cliente: ClienteDeCaptura) => Promise<T>): Promise<Resultado<T>> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const valor = await accion(s.cliente);
    refresh();
    return { ok: true, valor };
  } catch (e) {
    if (e instanceof ErrorCenso) {
      // Ya se entregó, pasó la hora de corte…: datos frescos para que la pantalla lo diga.
      refresh();
      return { ok: false, error: e.message };
    }
    return { ok: false, error: SIN_RED };
  }
}

/** «Dar por entregada»: un toque; queda registrado que la cerró el jefe. */
export async function darPorEntregadaAccion(clave: string): Promise<Resultado> {
  return hacer(async (c) => {
    await darPorEntregada(c, clave);
    return undefined;
  });
}

/** «Pedir que la entreguen»: el texto editable (por omisión el de la base) a todos los residentes. */
export async function pedirEntregaAccion(nota: string, clave: string): Promise<Resultado> {
  const texto = typeof nota === "string" ? nota.trim().slice(0, 140) : "";
  return hacer(async (c) => {
    await pedirEntrega(c, texto || null, clave);
    return undefined;
  });
}
