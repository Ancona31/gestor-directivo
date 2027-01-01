/**
 * El registro de cambios (fase 3, 1546 y 1548) con el cliente que se reciba. No conoce Next. Qué puede
 * preguntar y oír cada quien lo decide la base con la sesión, nunca el llamador. Solo lectura.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerDesde, paraPreguntar, type Desde } from "@/lib/en-vivo/cursor";
import type { CanalesDeCambios } from "@/lib/en-vivo/tipos";

/** Los módulos que pueden leer por cambios, cada uno con su interruptor por servicio. */
export type ModuloPorCambios = "piso" | "quirofano" | "material" | "acceso";

export interface CambiosAlAbrir {
  /** Con el que se pinta la pantalla: se pide ANTES de leer sus datos. */
  cursor: string;
  canales: string[];
  /** En cuáles ya se lee así; en los demás, como antes. */
  modulos: readonly string[];
}

/** Lo que necesita una pantalla al abrir; null sin acceso o si no se pudo. */
export async function leerCambiosAlAbrir(cliente: ClienteSupabase): Promise<CambiosAlAbrir | null> {
  try {
    const { data, error } = await cliente.schema("app").rpc("cambios_de_la_sesion");
    if (error || !data || typeof data !== "object" || Array.isArray(data)) return null;
    const { cursor, canales, modulos } = data;
    const textos = (x: unknown) =>
      Array.isArray(x) ? x.filter((y): y is string => typeof y === "string") : [];
    if (typeof cursor !== "string") return null;
    return { cursor, canales: textos(canales), modulos: textos(modulos) };
  } catch {
    return null;
  }
}

/** «¿Qué cambió desde que leí?» Lanza si no se pudo: quien pregunta lo repite. */
export async function leerCambiosDesde(
  cliente: ClienteSupabase,
  cursor: string | null,
): Promise<Desde> {
  const desde = paraPreguntar(typeof cursor === "string" ? cursor : null);
  const { data, error } = await cliente
    .schema("app")
    .rpc("cambios_desde", desde === null ? {} : { p_cursor: desde });
  const r = error ? null : leerDesde(data);
  if (!r) throw new Error("No se pudo preguntar qué cambió");
  return r;
}

/** Los canales de la sesión y el token de quien mira, para que se autoricen con SU sesión. */
export async function leerCanalesDeCambios(
  cliente: ClienteSupabase,
): Promise<CanalesDeCambios | null> {
  try {
    const [abrir, { data }] = await Promise.all([
      leerCambiosAlAbrir(cliente),
      cliente.auth.getSession(),
    ]);
    const s = data.session;
    if (!abrir?.canales.length || !s?.access_token) return null;
    return { topicos: abrir.canales, token: s.access_token, expira: (s.expires_at ?? 0) * 1000 };
  } catch {
    return null;
  }
}
