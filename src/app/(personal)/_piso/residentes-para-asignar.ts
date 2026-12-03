import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerGuardiaEn } from "@/lib/datos/guardias";

/** Un residente activo del servicio para asignarle un pendiente (lista corta de un toque). */
export interface ResidenteParaPedir {
  id: string;
  nombre: string;
  grado: string | null;
  guardia: string | null;
  /** Cubre la guardia de ahora (app.guardia_en): va primero, en la lista corta. */
  deGuardia: boolean;
}

/**
 * Residentes activos del servicio de la sesión (vista personal_lista, con su RLS), los de la
 * guardia de ahora primero, luego por grado y nombre. Lo usan el médico de base al pedir (0352) y
 * el jefe al dirigir un prioritario (0380). La base vuelve a comprobar a quién se asigna.
 */
export async function leerResidentesParaAsignar(
  cliente: ClienteSupabase,
): Promise<ResidenteParaPedir[]> {
  const [lista, guardia] = await Promise.all([
    cliente
      .from("personal_lista")
      .select("id, nombre_completo, grado, guardia")
      .eq("tipo", "residente"),
    leerGuardiaEn(cliente).catch(() => null),
  ]);
  if (lista.error) throw new Error(lista.error.message);
  const cubren = new Set((guardia?.actual.cubren ?? []).map((r) => r.id));
  return (lista.data ?? [])
    .filter((r): r is typeof r & { id: string; nombre_completo: string } =>
      Boolean(r.id && r.nombre_completo),
    )
    .map((r) => ({
      id: r.id,
      nombre: r.nombre_completo,
      grado: r.grado ?? null,
      guardia: r.guardia ?? null,
      deGuardia: cubren.has(r.id),
    }))
    .sort(
      (a, b) =>
        Number(b.deGuardia) - Number(a.deGuardia) ||
        (b.grado ?? "").localeCompare(a.grado ?? "") ||
        a.nombre.localeCompare(b.nombre, "es"),
    );
}
