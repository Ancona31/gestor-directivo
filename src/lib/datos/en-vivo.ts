import { huboLecturaFallida } from "./lecturas-fallidas";
import type { clienteServidor } from "./servidor";

type Cliente = Awaited<ReturnType<typeof clienteServidor>>;

/**
 * La huella del «en vivo» del servicio de la sesión (`app.en_vivo_version()`, 0590/0701): cambia
 * con cualquier escritura de las tablas que avisan. Solo lectura; el servicio lo decide la base con
 * la sesión. null si no se pudo leer (la pantalla, entonces, se pone al día una vez al conectar).
 *
 * q2: cada pantalla en vivo la lee ANTES que sus datos y se pinta con ella. Al quedar suscrito el
 * canal (y al reconectar o volver a la pestaña) la compara con la de ahora: lo que cambió en medio
 * llega sin esperar otro cambio. Ver `useEnVivo`.
 */
export async function leerHuellaEnVivo(cliente: Cliente): Promise<string | null> {
  try {
    const { data, error } = await cliente.schema("app").rpc("en_vivo_version");
    return error || typeof data !== "string" ? null : data;
  } catch {
    return null;
  }
}

/** La huella de una pantalla a la que le faltó una parte: nunca es igual a la de la base. */
export const HUELLA_INCOMPLETA = "lectura-incompleta";

/**
 * La huella que recibe la pantalla, pedida DESPUÉS de leer sus datos: la que se leyó antes que ellos o,
 * si alguna lectura de la petición falló (aunque la pantalla siga en pie con su respaldo),
 * `HUELLA_INCOMPLETA`. Así el siguiente aviso, sondeo o regreso a la pestaña relee, a su ritmo, hasta
 * que todo se lea.
 */
export function huellaDeLoLeido(cliente: object, huella: string | null): string | null {
  return huboLecturaFallida(cliente) ? HUELLA_INCOMPLETA : huella;
}
