/**
 * Quién puede usar una sala en la mesa (1186): UNA sola regla, los chips «Servicios que pueden
 * usarla» de la configuración de la colegiada (`TurnoMesa.permitidos`: null = todos). El dueño de un
 * tramo en «Mi servicio» (sala fija o casilla de un servicio, `soloServicioHospitalId`) ya no cierra
 * la sala a los demás; solo dice cuándo es el propio tramo de un jefe. Espejo de
 * `app.mesa_no_permitido`.
 */
import type { TurnoMesa } from "./tipos";

/** ¿El servicio puede ocupar este turno? (la sala abre y sus chips lo admiten). */
export function admiteServicio(t: Pick<TurnoMesa, "abierto" | "permitidos">, sh: string): boolean {
  return t.abierto && (t.permitidos === null || t.permitidos.includes(sh));
}

/** El porqué cuando no (el mismo texto de la base), o null si sí. */
export function porQueNoAdmite(
  t: Pick<TurnoMesa, "abierto" | "permitidos">,
  sh: string,
): string | null {
  if (!t.abierto) return "La sala no opera en ese turno";
  if (t.permitidos !== null && !t.permitidos.includes(sh)) return "Esa sala no la usa ese servicio";
  return null;
}

/**
 * El único servicio que puede usar la sala esos días (para «solo TyO» junto a su nombre), o null si
 * la usan varios o todos. Mira solo los turnos que abren.
 */
export function servicioUnicoDeSala(
  turnos: readonly (Pick<TurnoMesa, "abierto" | "permitidos"> | null | undefined)[],
): string | null {
  const unicos = new Set<string | null>();
  for (const t of turnos) {
    if (!t?.abierto) continue;
    unicos.add(t.permitidos?.length === 1 ? t.permitidos[0] : null);
  }
  if (unicos.size !== 1) return null;
  return [...unicos][0];
}
