/**
 * Llamadas de la SESIÓN (cliente de quien pide) que usa privilegiado/foto-acta.ts antes de tocar la
 * clave de servicio (E4C, 0992). Viven aquí para que lo privilegiado quede en lo privilegiado: primero
 * la base comprueba al moderador (o a quien ve la colegiada) y que el acta es de SU unidad; solo con su
 * respuesta actúa la clave.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";

/** Reserva el archivo de la foto del acta firmada (app.fn_reservar_foto_acta: moderador). */
export function reservarFotoActaEnLaBase(
  cliente: ClienteSupabase,
  actaId: string,
  mime: string,
  bytes: number,
) {
  return cliente
    .schema("app")
    .rpc("fn_reservar_foto_acta", { p_acta: actaId, p_mime: mime, p_bytes: bytes });
}

/** La pone en el acta, ya subida y confirmada (app.fn_poner_foto_acta: moderador). */
export function ponerFotoActaEnLaBase(cliente: ClienteSupabase, actaId: string, archivoId: string) {
  return cliente.schema("app").rpc("fn_poner_foto_acta", { p_acta: actaId, p_archivo: archivoId });
}

/** Dónde está la foto del acta (app.foto_acta: quien ve la colegiada; anota la lectura). */
export function fotoActaEnLaBase(cliente: ClienteSupabase, actaId: string) {
  return cliente.schema("app").rpc("foto_acta", { p_acta: actaId });
}

/**
 * La identidad (renglones y rutas de los logos) del servicio anfitrión de la colegiada de la
 * sesión, para el acta (app.identidad_de_la_colegiada, 1002: quien ve la colegiada; solo lectura).
 */
export function identidadDeLaColegiadaEnLaBase(cliente: ClienteSupabase) {
  return cliente.schema("app").rpc("identidad_de_la_colegiada");
}
