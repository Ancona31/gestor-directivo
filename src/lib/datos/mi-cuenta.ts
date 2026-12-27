import type { ClienteSupabase } from "./cookies";

/**
 * Lecturas de la cuenta de quien llama, con su sesión (la base decide de quién son). Sin Next.
 */

/** Su transición del enlace de antes al acceso nuevo (app.mi_transicion), o null. */
export function leerMiTransicion(cliente: ClienteSupabase) {
  return cliente
    .schema("app")
    .rpc("mi_transicion")
    .then(({ data }) => data?.[0] ?? null);
}

/** El día en que empieza quien aún no puede entrar (AAAA-MM-DD), o null. */
export function leerMiPrimerDia(cliente: ClienteSupabase) {
  return cliente
    .schema("app")
    .rpc("mi_primer_dia")
    .then(({ data }) => data ?? null);
}

/** Su foto vigente según la base (app.mi_foto: su ruta y si es obligatoria), o null. */
export function leerMiFotoVigente(cliente: ClienteSupabase) {
  return cliente
    .schema("app")
    .rpc("mi_foto")
    .then(({ data }) => data?.[0] ?? null);
}

/** Su apariencia guardada (app.fn_mi_apariencia), o undefined si no hay fila. */
export function leerMiApariencia(cliente: ClienteSupabase) {
  return cliente
    .schema("app")
    .rpc("fn_mi_apariencia")
    .then(({ data }) => data?.[0]);
}
