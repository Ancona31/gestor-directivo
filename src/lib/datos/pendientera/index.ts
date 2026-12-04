/**
 * Modo pendientes (0490–0491): lectura del estado y operaciones con la sesión de quien toca. La
 * base decide el servicio, la persona y si es residente; del cliente solo llegan los ids de lo que
 * se tocó, la clave de la tanda y la clave de idempotencia.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { errorCenso } from "@/lib/datos/censo/errores";
import { leerEstadoModo } from "@/lib/dominio/pendientera/estado";
import type { Dispositivo, EstadoModo, MotivoNoSePudoModo } from "@/lib/dominio/pendientera/tipos";
import type { Database } from "@/tipos/bd";

type FuncionesApp = Database["app"]["Functions"];

async function llamar<N extends keyof FuncionesApp>(
  cliente: ClienteSupabase,
  nombre: N,
  args: FuncionesApp[N]["Args"],
): Promise<FuncionesApp[N]["Returns"]> {
  const rpc = cliente.schema("app").rpc as unknown as (
    n: string,
    a: unknown,
  ) => PromiseLike<{
    data: unknown;
    error: { code?: string; message: string; hint?: string; details?: string } | null;
  }>;
  const { data, error } = await rpc.call(cliente.schema("app"), nombre, args);
  if (error) throw errorCenso(error);
  return data as FuncionesApp[N]["Returns"];
}

/** Lo que la base sabe del modo (tomas, aplazamientos, presencias, hechos de hoy). */
export async function leerModo(cliente: ClienteSupabase): Promise<EstadoModo> {
  return leerEstadoModo(
    await llamar(cliente, "modo_estado", {} as FuncionesApp["modo_estado"]["Args"]),
  );
}

/** Versión del modo para el sondeo (barata; null sin sesión). */
export async function leerVersionModo(cliente: ClienteSupabase): Promise<string | null> {
  const { data, error } = await cliente.schema("app").rpc("modo_version");
  return error ? null : (data ?? "");
}

export interface TandaTomada {
  tomados: string[];
  /** Lo que otro alcanzó a tomar primero. */
  deOtros: { pendienteId: string; nombre: string }[];
  noDisponibles: string[];
}

/** «Empezar»: la tanda es mía; a los demás se les propone otra cosa. Idempotente por tanda. */
export async function tomarTanda(
  cliente: ClienteSupabase,
  pendientes: string[],
  tanda: string,
): Promise<TandaTomada> {
  const r = (await llamar(cliente, "fn_modo_tomar", {
    p_pendientes: pendientes,
    p_tanda: tanda,
  })) as {
    tomados?: string[];
    de_otros?: { pendiente_id: string; persona?: { nombre?: string } }[];
    no_disponibles?: string[];
  } | null;
  return {
    tomados: r?.tomados ?? [],
    deOtros: (r?.de_otros ?? []).map((x) => ({
      pendienteId: x.pendiente_id,
      nombre: x.persona?.nombre ?? "Otro residente",
    })),
    noDisponibles: r?.no_disponibles ?? [],
  };
}

/** Salir de la tanda sin terminarla (lo que queda vuelve a ofrecerse). */
export async function soltarTanda(cliente: ClienteSupabase, pendientes: string[]): Promise<void> {
  await llamar(cliente, "fn_modo_soltar", { p_pendientes: pendientes });
}

/** «No ahora»: «Más tarde» (sin motivo) o «No se pudo» (con motivo). Idempotente por clave. */
export async function aplazar(
  cliente: ClienteSupabase,
  a: {
    pendientes: string[];
    clase: "mas_tarde" | "no_se_pudo";
    motivo: MotivoNoSePudoModo | null;
    nota: string | null;
    clave: string;
  },
): Promise<void> {
  await llamar(cliente, "fn_modo_aplazar", {
    p_pendientes: a.pendientes,
    p_clase: a.clase,
    p_motivo: a.motivo as string,
    p_nota: a.nota as string,
    p_clave: a.clave,
  });
}

/** «Sigo aquí» desde este aparato; devuelve la versión del modo (para el sondeo). */
export async function latido(
  cliente: ClienteSupabase,
  dispositivo: Dispositivo,
): Promise<string | null> {
  try {
    return (
      ((await llamar(cliente, "fn_modo_latido", { p_dispositivo: dispositivo })) as
        string | null) ?? null
    );
  } catch {
    return null;
  }
}
