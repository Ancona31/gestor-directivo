/**
 * Quién puede usar una sala en la mesa (1186): UNA sola regla, los chips «Servicios que pueden
 * usarla» de la configuración de la colegiada (`TurnoMesa.permitidos`: null = todos). El dueño de un
 * tramo en «Mi servicio» (sala fija o casilla de un servicio, `soloServicioHospitalId`) ya no cierra
 * la sala a los demás; solo dice cuándo es el propio tramo de un jefe. Espejo de
 * `app.mesa_no_permitido`.
 */
import type { PrestamoEspacioMesa, TurnoMesa } from "./tipos";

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

/**
 * Sala propia en la mesa (Mi servicio por bloques, S4; espejo de `app.mesa_no_permitido`, 1220).
 * Una sala propia (chips de un solo servicio) se ve en la mesa en solo lectura; la mesa solo usa de
 * ella lo que su dueño PRESTÓ (un espacio o el turno completo, libre para cualquier servicio que opera,
 * aunque los chips no lo admitan) y, con la junta ya iniciada, lo que OFRECE (sus espacios libres). El
 * dueño no aparta en la mesa en su sala propia: lo hace en «Mi servicio».
 */
type TurnoPropia = Pick<TurnoMesa, "abierto" | "permitidos"> &
  Partial<Pick<TurnoMesa, "propiaDe" | "ofrecido" | "ofrecidoAbierto" | "espacios" | "prestados">>;

/** El préstamo libre (nadie lo ha tomado) de ese espacio, o null. */
export function prestamoLibreEn(
  t: TurnoPropia,
  espacio: number | null,
): PrestamoEspacioMesa | { completo: boolean; tomado: false } | null {
  if (espacio === null) return null;
  const e = t.espacios?.find((x) => x.espacio === espacio && x.prestamo && !x.prestamo.tomado);
  if (e?.prestamo) return e.prestamo;
  const p = t.prestados?.find((x) => x.espacio === espacio && !x.tomado);
  return p ? { completo: p.completo, tomado: false } : null;
}

/** El porqué (el mismo texto de la base) cuando ese servicio no ocupa ese espacio, o null si sí. */
export function porQueNoEnEspacio(
  t: TurnoPropia,
  sh: string,
  espacio: number | null,
): string | null {
  if (!t.abierto) return "La sala no opera en ese turno";
  const propia = t.propiaDe ?? null;
  if (propia) {
    if (propia === sh) return "Tu sala propia se programa en Mi servicio";
    if (prestamoLibreEn(t, espacio)) return null;
    if (t.ofrecidoAbierto) return null;
    return "Esa sala no la usa ese servicio";
  }
  return porQueNoAdmite(t, sh);
}

/**
 * Qué es un espacio LIBRE de la mesa según su sala:
 *   colegiada  sala de la colegiada (sus chips deciden);
 *   prestado   su dueño lo prestó: libre para cualquiera que opera;
 *   ofrecido   la sala propia lo ofrece y la junta ya inició (en sesión, congelada o cerrada);
 *   candado    la sala propia lo ofrece, pero la junta aún no inicia (aparece al iniciarla);
 *   propia     sala propia sin préstamo ni oferta: solo la usa su dueño (en «Mi servicio»).
 */
export type ClaseLibre = "colegiada" | "prestado" | "ofrecido" | "candado" | "propia";

export function claseDeLibre(t: TurnoPropia, espacio: number | null): ClaseLibre {
  if (!t.propiaDe) return "colegiada";
  if (prestamoLibreEn(t, espacio)) return "prestado";
  if (t.ofrecidoAbierto) return "ofrecido";
  if (t.ofrecido) return "candado";
  return "propia";
}
