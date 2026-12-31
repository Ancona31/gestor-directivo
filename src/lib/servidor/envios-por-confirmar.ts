import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  estadoDelEnvio,
  telegramConfigurado,
  type EstadoTelegram,
} from "@/lib/servidor/privilegiado/telegram-codigos";

/** Cuántos envíos se piden a Telegram a la vez. */
export const ENVIOS_A_LA_VEZ = 4;

/** Corre `tarea` sobre cada elemento, de `cuantos` en `cuantos`, en orden. */
export async function enLotes<T, R>(
  lista: T[],
  cuantos: number,
  tarea: (x: T) => Promise<R>,
): Promise<R[]> {
  const salida: R[] = [];
  for (let i = 0; i < lista.length; i += cuantos)
    salida.push(...(await Promise.all(lista.slice(i, i + cuantos).map(tarea))));
  return salida;
}

/**
 * Pregunta a Telegram por los envíos 'pendiente' de la última hora (de la jefatura o del
 * moderador que llama) y apunta los que ya se entregaron o fallaron. Devuelve el
 * estado nuevo de cada persona que cambió (para la pantalla de «Enviados»).
 */
export async function confirmarEnviosPendientes(cliente: ClienteSupabase): Promise<{
  estados: { personaId: string; estado: EstadoTelegram }[];
}> {
  if (!telegramConfigurado()) return { estados: [] };
  const app = cliente.schema("app");
  const [piso, colegiada] = await Promise.all([
    app.rpc("envios_del_servicio", { p_limite: 100 }),
    app.rpc("envios_de_la_colegiada", { p_limite: 100 }),
  ]);
  const desde = Date.now() - 60 * 60 * 1000;
  const pendientes = [...(piso.data ?? []), ...(colegiada.data ?? [])]
    .filter(
      (e) =>
        e.canal === "telegram" &&
        e.estado === "pendiente" &&
        e.proveedor_id &&
        Date.parse(e.creado_en) >= desde,
    )
    .slice(0, 50);
  const estados: { personaId: string; estado: EstadoTelegram }[] = [];
  await enLotes(pendientes, ENVIOS_A_LA_VEZ, async (e) => {
    const estado = await estadoDelEnvio(e.proveedor_id as string);
    if (!estado || estado === "pendiente") return;
    const { data } = await app.rpc("fn_actualizar_envio", { p_envio: e.id, p_estado: estado });
    if (data) estados.push({ personaId: e.personal_id, estado });
  });
  return { estados };
}
