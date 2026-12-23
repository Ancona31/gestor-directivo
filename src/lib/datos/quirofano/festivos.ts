/**
 * Lecturas de festivos y días hábiles de Quirófano (0870), con el cliente de la sesión del usuario.
 * La unidad la pone la base (`app.unidad_quirofano()`), nunca el cliente. Proveedor, kiosko o sin
 * sesión: la base responde 42501 y aquí se lanza un error.
 *
 *  - leerFestivos(desde, hasta)         los vigentes de la unidad (fábrica − quitados + agregados),
 *                                       listos para `ContextoTablero.festivos` y `festivosEntre`.
 *  - leerCambiosDeFestivos(anio)        los cambios de la unidad en ese año, vigentes y anulados
 *                                       (pantalla de configuración: interruptores con su versión).
 *  - leerDiasHabiles(desde, hasta)      `app.dias_habiles_entre`: lunes a viernes sin festivos de
 *                                       la unidad; el día `desde` no cuenta.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { CambioFestivo } from "@/lib/dominio/quirofano/festivos";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Fecha → nombre, en orden de fecha. */
export async function leerFestivos(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<Record<string, string>> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) throw new Error("Fechas no válidas.");
  const { data, error } = await cliente
    .schema("app")
    .rpc("festivos_de", { p_desde: desde, p_hasta: hasta });
  if (error) throw new Error("No se pudieron leer los festivos.");
  return Object.fromEntries((data ?? []).map((f) => [f.fecha, f.nombre]));
}

/** Un cambio guardado de la unidad sobre los de fábrica. */
export interface CambioFestivoGuardado extends CambioFestivo {
  id: string;
  version: number;
  /** Sembrado por Argus (la jornada electoral federal), no escrito por el jefe. */
  deFabrica: boolean;
  /** Anulado: ya no cuenta (lo de fábrica volvió, o el agregado se apagó). */
  anulado: boolean;
}

export async function leerCambiosDeFestivos(
  cliente: ClienteSupabase,
  anio: number,
): Promise<CambioFestivoGuardado[]> {
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2199) throw new Error("Año no válido.");
  const { data, error } = await cliente
    .from("festivos")
    .select("id, fecha, nombre, cambio, de_fabrica, anulado_en, version")
    .gte("fecha", `${anio}-01-01`)
    .lte("fecha", `${anio}-12-31`)
    .order("fecha")
    .order("creado_en", { ascending: false });
  if (error) throw new Error("No se pudieron leer los festivos.");
  return (data ?? []).map((f) => ({
    id: f.id,
    fecha: f.fecha,
    nombre: f.nombre,
    cambio: f.cambio === "quitado" ? "quitado" : "agregado",
    deFabrica: f.de_fabrica,
    anulado: f.anulado_en !== null,
    version: f.version,
  }));
}

export async function leerDiasHabiles(
  cliente: ClienteSupabase,
  desde: string,
  hasta: string,
): Promise<number> {
  if (!FECHA.test(desde) || !FECHA.test(hasta)) throw new Error("Fechas no válidas.");
  const { data, error } = await cliente
    .schema("app")
    .rpc("dias_habiles_entre", { p_desde: desde, p_hasta: hasta });
  if (error || typeof data !== "number") throw new Error("No se pudieron contar los días hábiles.");
  return data;
}
