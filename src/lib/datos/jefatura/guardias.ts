import { codigoDeSqlstate } from "@/lib/datos/errores";
import type { ConLoVisto, SalidaConChoque } from "./choque";
import type { GuardiaVista, Proteccion } from "@/lib/dominio/guardado-personas";
import {
  bien,
  FECHA,
  mal,
  malPorChoque,
  mensajeDeBase,
  type Salida,
  type SesionJefe,
} from "./comun";

/**
 * Casos de uso de las guardias de residentes y su rotación (0172–0174, 0186). Cada uno es una
 * función atómica de la base (app.fn_guardia*); aquí solo se valida la forma y se traduce el
 * error. Nada se borra. Todos llevan lo que se vio y la clave contra repetidos (1325, 1326).
 */

/** La rotación que se ve: el día del ancla lo cubre orden[0]. */
export interface ArranqueVisto {
  ancla: string;
  orden: string[];
}

/** Al reactivar no hay nombre que revisar: la regla que falta es el tope de la rotación (0172). */
const MUCHAS_GUARDIAS = "La rotación lleva hasta 12 guardias.";

function malGuardia(
  error: { code?: string; message: string; hint?: string | null; details?: string | null },
  siRestriccion = "El nombre lleva de 1 a 20 caracteres.",
): SalidaConChoque<never> {
  const choque = malPorChoque(error);
  if (choque) return choque;
  const codigo = codigoDeSqlstate(error.code);
  if (codigo === "repetido") return mal("Ya hay una guardia con ese nombre.");
  if (codigo === "restriccion") return mal(siRestriccion);
  if (codigo === "dato_invalido") return mal(error.message);
  return mal(mensajeDeBase(error));
}

/**
 * Primera configuración: crea las guardias A, B, C… y arranca la rotación hoy con la primera. Si otra
 * persona ya la hizo distinta, choca; al poner la propia, las que sobran salen de la rotación.
 */
export async function iniciarGuardias(
  s: SesionJefe,
  cuantas: number,
  { visto, clave }: ConLoVisto<{ guardias: string[] }>,
): Promise<SalidaConChoque<{ ids: string[] }>> {
  if (!Number.isInteger(cuantas) || cuantas < 2 || cuantas > 8)
    return mal("Elige de 2 a 8 guardias.");
  const nombres = Array.from({ length: cuantas }, (_, i) => String.fromCharCode(65 + i));
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_guardias_iniciar", { nombres, p_visto: visto, p_clave: clave });
  if (error || !data) return error ? malGuardia(error) : mal("No se pudo guardar.");
  return bien({ ids: data });
}

/** Agrega una guardia: entra al final de la rotación desde mañana. Repetir la clave no la duplica. */
export async function crearGuardia(
  s: SesionJefe,
  nombre: string,
  clave: string,
): Promise<SalidaConChoque<{ id: string }>> {
  const limpio = nombre.trim();
  if (!limpio || limpio.length > 20) return mal("El nombre lleva de 1 a 20 caracteres.");
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_guardia_crear", { p_nombre: limpio, p_clave: clave });
  if (error || !data) return error ? malGuardia(error) : mal("No se pudo guardar.");
  return bien({ id: data });
}

export async function renombrarGuardia(
  s: SesionJefe,
  id: string,
  nombre: string,
  { visto, clave }: ConLoVisto<{ nombre: string }>,
): Promise<SalidaConChoque> {
  const limpio = nombre.trim();
  if (!limpio || limpio.length > 20) return mal("El nombre lleva de 1 a 20 caracteres.");
  const { error } = await s.cliente.schema("app").rpc("fn_guardia_renombrar", {
    p_guardia: id,
    p_nombre: limpio,
    p_visto: visto,
    p_clave: clave,
  });
  if (error) return malGuardia(error);
  return bien(undefined);
}

/**
 * Desactiva (sale de la rotación desde mañana) o reactiva (vuelve al final; con `aSuLugar`, que es
 * «Deshacer», al que tenía: 1358). Nada se borra. `cambio` false: ya estaba así.
 */
export async function activarGuardia(
  s: SesionJefe,
  id: string,
  activa: boolean,
  { visto, clave }: ConLoVisto<{ activa: boolean }>,
  aSuLugar = false,
): Promise<SalidaConChoque<{ cambio: boolean }>> {
  const { data, error } = await s.cliente.schema("app").rpc("fn_guardia_activa", {
    p_guardia: id,
    p_activa: activa,
    p_visto: visto,
    p_clave: clave,
    ...(aSuLugar ? { p_a_su_lugar: true } : {}),
  });
  if (error) return malGuardia(error, MUCHAS_GUARDIAS);
  return bien({ cambio: (data as { cambio?: boolean } | null)?.cambio !== false });
}

/**
 * El ancla: «Las guardias en Argus arrancan el `desde` con orden[0]». La rotación es cíclica
 * (hacia adelante y hacia atrás) y rige desde el relevo de hoy (0186). Depende de toda la
 * rotación: si otra persona la cambió, choca.
 */
export async function fijarRotacion(
  s: SesionJefe,
  desde: string,
  orden: string[],
  { visto, clave }: ConLoVisto<{ rotacion: ArranqueVisto | null }>,
): Promise<SalidaConChoque<{ id: string }>> {
  if (!FECHA.test(desde)) return mal("Elige la fecha de arranque.");
  if (orden.length === 0) return mal("La rotación lleva al menos una guardia.");
  const { data, error } = await s.cliente.schema("app").rpc("fn_fijar_rotacion", {
    p_desde: desde,
    p_orden: orden,
    p_visto: { rotacion: visto.rotacion && { ...visto.rotacion } },
    p_clave: clave,
  });
  if (error || !data) return error ? malGuardia(error) : mal("No se pudo guardar.");
  return bien({ id: data });
}

/**
 * Orden nuevo de la rotación desde mañana; hoy no cambia y el ancla conserva su fecha. Solo ordena:
 * la guardia que otra persona agregó mientras tanto sigue en la rotación. Devuelve el que quedó.
 */
export async function ordenarRotacion(
  s: SesionJefe,
  orden: string[],
  { visto, clave }: ConLoVisto<{ orden: string[] }>,
): Promise<SalidaConChoque<{ orden: string[] }>> {
  if (orden.length === 0) return mal("La rotación lleva al menos una guardia.");
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_ordenar_rotacion", { p_orden: orden, p_visto: visto, p_clave: clave });
  if (error || !data) return error ? malGuardia(error) : mal("No se pudo guardar.");
  return bien({ orden: data });
}

/** Lo que contesta app.fn_cambiar_guardia (1602). */
export interface GuardiaCambiada {
  /** Null: se deshizo y quedó sin guardia. */
  id: string | null;
  /** El día de guardia desde el que vale (a las 07:00). */
  desde: string;
  /** Ya la tenía para ese día: no se guardó nada suyo. */
  igual: boolean;
  /** Es la que ya tiene hoy: se queda en ella. */
  vuelve: boolean;
}

/**
 * Cambia la guardia de un residente desde las 07:00 siguientes, o desde su primer día (la anterior queda en su historia).
 * Null solo deshace: quita la que estaba por empezar a quien hoy no tiene ninguna. `deshace`: el día desde el que
 * valía el cambio que se deshace; si ya empezó, la base lo rechaza.
 */
export async function cambiarGuardia(
  s: SesionJefe,
  residenteId: string,
  guardiaId: string | null,
  proteccion?: Proteccion<GuardiaVista>,
  deshace?: string,
): Promise<Salida<GuardiaCambiada>> {
  const { data, error } = await s.cliente.schema("app").rpc("fn_cambiar_guardia", {
    p_residente: residenteId,
    // Los tipos generados no dicen que acepta nulo.
    p_guardia: guardiaId as string,
    p_visto: proteccion?.visto,
    p_clave: proteccion?.clave,
    p_deshace: deshace,
  });
  if (error || !data)
    return error ? (malPorChoque(error) ?? malGuardia(error)) : mal("No se pudo guardar.");
  return bien(data as unknown as GuardiaCambiada);
}
