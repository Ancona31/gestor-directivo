import { entregasDelTablero, type EntregaCruda, type EntregaTablero } from "@/lib/dominio/tablero";
import type { ClienteSupabase } from "./cookies";

/**
 * Las últimas entregas de guardia del servicio, la más reciente primero, de guardia a guardia, con
 * pacientes, secciones, si la cerró quien recibía y su acuse «Recibido» (0330). Con la sesión de
 * quien mira: la RLS de entregas_guardia, acuses_entrega, guardias y personal deja leer al jefe y
 * al personal del piso SOLO su servicio. Es lo que el tablero del jefe enseñaba (la última y la
 * anterior) y lo que ahora lista «Entregas anteriores» en Resumen de piso. Lanza si la lectura de
 * las entregas falla (cada pantalla decide qué decir); sin acuses o sin nombres, se degrada.
 */
export async function leerEntregasRecientes(
  cliente: ClienteSupabase,
  limite: number,
): Promise<EntregaTablero[]> {
  const [entregas, personal, guardias] = await Promise.all([
    cliente
      .from("entregas_guardia")
      .select(
        "id, recibe_id, pacientes, secciones, entregada_en, guardia_entrega_id, guardia_recibe_id, cerro_quien_recibe, pendientes_dejados",
      )
      .order("entregada_en", { ascending: false })
      .limit(limite),
    cliente.from("personal").select("id, nombre_completo"),
    cliente.from("guardias").select("id, nombre"),
  ]);
  if (entregas.error) throw new Error(entregas.error.message);
  const filas = entregas.data ?? [];
  const nombres = new Map((personal.data ?? []).map((p) => [p.id, p.nombre_completo]));
  // De guardia a guardia, según la rotación al entregar (0177, 0185). Quien tocó el botón
  // (entrega_por) es solo auditoría: no se lee aquí. Las entregas viejas traen recibe_id.
  const guardiaPorId = new Map((guardias.data ?? []).map((g) => [g.id, g.nombre]));
  const acuses = filas.length
    ? await cliente
        .from("acuses_entrega")
        .select("entrega_id, recibio_por, recibido_en, automatico")
        .in(
          "entrega_id",
          filas.map((e) => e.id),
        )
    : null;
  const porEntrega = new Map(
    (acuses && !acuses.error ? (acuses.data ?? []) : []).map((a) => [a.entrega_id, a]),
  );
  const crudas: EntregaCruda[] = filas.map((e) => {
    const a = porEntrega.get(e.id);
    return {
      ...e,
      guardia_entrega: e.guardia_entrega_id
        ? (guardiaPorId.get(e.guardia_entrega_id) ?? null)
        : null,
      guardia_recibe: e.guardia_recibe_id ? (guardiaPorId.get(e.guardia_recibe_id) ?? null) : null,
      recibida: a
        ? {
            por: nombres.get(a.recibio_por) ?? "alguien de la guardia",
            en: a.recibido_en,
            automatico: a.automatico,
          }
        : null,
    };
  });
  return entregasDelTablero(crudas, nombres);
}
