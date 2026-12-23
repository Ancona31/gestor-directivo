/**
 * Avisos de la mesa dentro de la app (1175; el mecanismo de siempre, `public.notificaciones`):
 * al moderador, lo que un jefe pide después del cierre (mientras espera); a quien lo pidió, la
 * respuesta; y a cada moderador, desde las 14:00, que falta liberar la programación oficial (1247). La
 * sesión decide de quién son. Sin Next (patrón MCP: `(cliente, datos)`).
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { AvisoMesa, ResultadoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { DATOS, esFecha, esId, fallo } from "./comun";

export async function leerAvisosMesa(cliente: ClienteSupabase): Promise<AvisoMesa[]> {
  const { data, error } = await cliente.schema("app").rpc("mesa_avisos");
  if (error || !Array.isArray(data)) return [];
  return (data as unknown[]).flatMap((x) => {
    const a = (x ?? {}) as Record<string, unknown>;
    if (!esId(a.id) || typeof a.titulo !== "string") return [];
    return [
      {
        id: a.id,
        tipo: String(a.tipo ?? ""),
        titulo: a.titulo,
        cuerpo: typeof a.cuerpo === "string" ? a.cuerpo : null,
        creadoEn: String(a.creadoEn ?? ""),
        solicitudId: esId(a.solicitudId) ? a.solicitudId : null,
        porAutorizar: a.porAutorizar === true,
        dia: esFecha(a.dia) ? a.dia : null,
      },
    ];
  });
}

/** «Listo»: marca leídos los avisos (solo los propios; la base ignora los demás). */
export async function marcarAvisosMesa(
  cliente: ClienteSupabase,
  d: { ids: string[] },
): Promise<ResultadoMesa<{ marcados: number }>> {
  if (!Array.isArray(d?.ids) || !d.ids.length || d.ids.length > 50 || !d.ids.every(esId))
    return DATOS;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_mesa_avisos_vistos", { p_avisos: d.ids });
  if (error) return fallo(error);
  return { ok: true, avisos: [], marcados: Number(data ?? 0) };
}
