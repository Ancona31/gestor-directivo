import { connection, NextResponse } from "next/server";
import { CABECERAS_SIN_RASTRO } from "@/lib/acceso/canje";
import { TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { sesionDeCaptura } from "@/lib/datos/censo/sesion";
import { clienteServidor } from "@/lib/datos/servidor";
import { CABECERA_QUIEN } from "@/lib/navegacion/leer-api";
import { SESION_CERRADA } from "@/lib/navegacion/sesion-cerrada";

/**
 * Lo común de las lecturas de la ficha por GET (`/api/censo/ficha`, direcciones, miniaturas y
 * evidencia). Son rutas y no acciones porque las acciones de un cliente se despachan de una en una;
 * aquí van a la par y el navegador las cancela. No pasan por el proxy: leer no marca actividad del
 * dispositivo, así que no pospone el bloqueo por inactividad.
 */

export function responder(cuerpo: unknown, estado = 200, cabeceras: Record<string, string> = {}) {
  return NextResponse.json(cuerpo, {
    status: estado,
    headers: { ...CABECERAS_SIN_RASTRO, ...cabeceras },
  });
}

export const peticionInvalida = () => responder({ ok: false, error: "Petición no válida." }, 400);
export const sinSesion = () =>
  responder({ ok: false, error: SESION_CERRADA, sesionVencida: true }, 401);

/**
 * El cliente con la sesión de quien mira (la misma regla de las acciones que solo leen), o ya la
 * respuesta: 401 si está bloqueada, cerrada o no es del piso; 503 si no se pudo comprobar, que no es lo
 * mismo. `cabeceras` dice de quién es la respuesta: si en este equipo cambió la persona, el navegador
 * suelta lo que guardaba de la anterior.
 */
export async function quienLee() {
  await connection();
  const cliente = await clienteServidor();
  try {
    const captura = await sesionDeCaptura(cliente);
    if (!captura) return sinSesion();
    const cuenta = captura.tipo === "jefe" ? captura.jefe.id : captura.sesion.id;
    return {
      cliente,
      personalId: captura.personalId ?? null,
      cabeceras: { [CABECERA_QUIEN]: `${cuenta}.${captura.personalId ?? ""}` },
    };
  } catch (e) {
    console.error(`[censo] no se pudo leer la sesión: ${e instanceof Error ? e.message : e}`);
    return responder({ ok: false, error: TEXTO_SIN_COMPROBAR }, 503);
  }
}
