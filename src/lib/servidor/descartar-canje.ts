import type { ClienteSupabase } from "@/lib/datos/cookies";
import { descartarUsuarioAnonimo } from "@/lib/servidor/privilegiado/acceso";

/** Lo que se espera antes de cada intento: la base acaba de no contestar. */
const ESPERAS_MS = [0, 3_000, 10_000];

/**
 * Se perdió la respuesta al abrir un enlace y tampoco se pudo leer si quedó usado. La sesión nueva no
 * se le entrega a nadie: si quedó abierta, se cierra (con ella misma, para que no ocupe un equipo de la
 * persona); si nunca se hizo, se borra su usuario anónimo. Nunca falla: si no se pudo, queda en el
 * registro del servidor.
 */
export async function descartarCanje(cliente: ClienteSupabase, usuarioId: string): Promise<void> {
  let causa: unknown;
  for (const ms of ESPERAS_MS) {
    if (ms) await new Promise((listo) => setTimeout(listo, ms));
    try {
      const { data: cerrada } = await cliente
        .schema("app")
        .rpc("fn_cerrar_mi_dispositivo", { sesion: usuarioId });
      if (!cerrada) await descartarUsuarioAnonimo(usuarioId);
      return;
    } catch (e) {
      causa = e;
    }
  }
  console.error(
    `La sesión de un enlace sin terminar puede seguir abierta (${usuarioId}):`,
    causa instanceof Error ? causa.message : causa,
  );
}
