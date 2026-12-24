import { connection, NextResponse } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";

/**
 * Lo común de las lecturas de la ficha por GET (`/api/censo/ficha`, direcciones y miniaturas). Son
 * rutas y no acciones porque las acciones de un cliente se despachan de una en una; aquí van a la par
 * y el navegador las cancela. No pasan por el proxy: leer no marca actividad del dispositivo, así que
 * no pospone el bloqueo por inactividad.
 */

export const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";

export function responder(cuerpo: unknown, estado = 200) {
  return NextResponse.json(cuerpo, { status: estado, headers: CABECERAS_SIN_RASTRO });
}

export const peticionInvalida = () => responder({ ok: false, error: "Petición no válida." }, 400);
export const sinSesion = () =>
  responder({ ok: false, error: SESION_VENCIDA, sesionVencida: true }, 401);

/** El cliente con la sesión de quien mira (la misma guarda de las acciones que solo leen), o null. */
export async function clienteQueLee() {
  await connection();
  return (await capturaVigente())?.cliente ?? null;
}
