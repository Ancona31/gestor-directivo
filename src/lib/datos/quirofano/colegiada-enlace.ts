/**
 * Llamadas de la SESIÓN (cliente de quien pide) que usan privilegiado/enlace-colegiada.ts y
 * privilegiado/foto-acta.ts antes de tocar la clave de servicio (E4C, 0992–0993). Viven aquí para que
 * lo privilegiado quede en lo privilegiado: primero la base comprueba al moderador (o a quien ve la
 * colegiada) y que el ciclo o el acta son de SU unidad; solo con su respuesta actúa la clave.
 */
import type { Json } from "@/tipos/bd";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Visto } from "@/lib/dominio/guardado";
import type { EnlaceVisto, FotoVista } from "@/lib/dominio/quirofano/choque-acta";

/** Lo visto al abrir y la clave contra repetidos (1467). */
export interface VistoYClave<T extends object> {
  visto?: Visto<T>;
  clave?: string;
}

/** El enlace público de una colegiada (app.enlace_publico_de: moderador). */
export function enlaceEnLaBase(cliente: ClienteSupabase, cicloId: string) {
  return cliente.schema("app").rpc("enlace_publico_de", { p_ciclo: cicloId });
}

/**
 * Crear, cambiar o apagar el enlace (app.fn_enlace_publico: moderador). «al_cerrar» (1007): crear
 * solo si el ciclo nunca tuvo enlace; el que el moderador apagó sigue apagado.
 */
export function cambiarEnlaceEnLaBase(
  cliente: ClienteSupabase,
  accion: "crear" | "cambiar" | "apagar" | "al_cerrar",
  cicloId: string,
  nuevo?: { id: string; hash: string; version: number },
  x: VistoYClave<EnlaceVisto> = {},
) {
  return cliente.schema("app").rpc("fn_enlace_publico", {
    p_accion: accion,
    p_ciclo: cicloId,
    ...(nuevo ? { p_id: nuevo.id, p_hash: nuevo.hash, p_version: nuevo.version } : {}),
    p_visto: x.visto as Json | undefined,
    p_clave: x.clave,
  });
}

/**
 * Reserva el archivo de la foto del acta firmada (app.fn_reservar_foto_acta: moderador). Con lo visto, si el acta ya
 * cambió lo dice sin reservar (1467).
 */
export function reservarFotoActaEnLaBase(
  cliente: ClienteSupabase,
  actaId: string,
  mime: string,
  bytes: number,
  visto?: Visto<FotoVista>,
) {
  return cliente.schema("app").rpc("fn_reservar_foto_acta", {
    p_acta: actaId,
    p_mime: mime,
    p_bytes: bytes,
    p_visto: visto as Json | undefined,
  });
}

/** La que se eligió y no se puso: da de baja su archivo (app.fn_descartar_foto_acta: quien la reservó). */
export function descartarFotoActaEnLaBase(
  cliente: ClienteSupabase,
  actaId: string,
  archivoId: string,
) {
  return cliente
    .schema("app")
    .rpc("fn_descartar_foto_acta", { p_acta: actaId, p_archivo: archivoId });
}

/** La pone en el acta, ya subida y confirmada (app.fn_poner_foto_acta: moderador). */
export function ponerFotoActaEnLaBase(
  cliente: ClienteSupabase,
  actaId: string,
  archivoId: string,
  x: VistoYClave<FotoVista> = {},
) {
  return cliente.schema("app").rpc("fn_poner_foto_acta", {
    p_acta: actaId,
    p_archivo: archivoId,
    p_visto: x.visto as Json | undefined,
    p_clave: x.clave,
  });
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
