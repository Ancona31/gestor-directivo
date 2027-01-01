import { HUELLA_INCOMPLETA } from "@/lib/en-vivo/huella";
import { huboLecturaFallida } from "./lecturas-fallidas";
import type { CanalEnVivo } from "@/lib/en-vivo/tipos";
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

/**
 * Con qué se pinta una pantalla del piso (1551), pedido ANTES que sus datos: el cursor del registro de
 * cambios si el servicio ya lee por él (`esCursor`) o, si no, la huella de arriba. Una sola consulta.
 */
export async function leerHuellaDeLaPantalla(cliente: Cliente): Promise<string | null> {
  try {
    const { data, error } = await cliente.schema("app").rpc("huella_de_la_pantalla");
    return error || typeof data !== "string" ? null : data;
  } catch {
    return null;
  }
}

/** Una lectura aparte con el cursor con que se leyó, para saber después si ya trae un cambio. */
export async function leerConCursor<T>(
  cliente: Cliente,
  leer: () => Promise<T>,
): Promise<{ cursor: string | null; valor: T }> {
  const cursor = await leerHuellaDeLaPantalla(cliente);
  const valor = await leer();
  return { cursor: huellaDeLoLeido(cliente, cursor), valor };
}

/**
 * Lo que el navegador necesita para oír los cambios de su servicio: el tema privado (lo decide la base
 * con la sesión: `app.en_vivo_canal()`, 0590) y el token de quien mira, para que el canal se autorice
 * con SU sesión (RLS de realtime.messages). Es el mismo que ya vive en sus cookies. Sin sesión: null.
 */
export async function leerCanalDelPiso(cliente: Cliente): Promise<CanalEnVivo | null> {
  try {
    const [{ data: topico, error }, { data: sesion }] = await Promise.all([
      cliente.schema("app").rpc("en_vivo_canal"),
      cliente.auth.getSession(),
    ]);
    const s = sesion.session;
    if (error || typeof topico !== "string" || !topico || !s?.access_token) return null;
    return { topico, token: s.access_token, expira: (s.expires_at ?? 0) * 1000 };
  } catch {
    return null;
  }
}

export { HUELLA_INCOMPLETA };

/**
 * La huella que recibe la pantalla, pedida DESPUÉS de leer sus datos: la que se leyó antes que ellos o,
 * si alguna lectura de la petición falló (aunque la pantalla siga en pie con su respaldo),
 * `HUELLA_INCOMPLETA`. Así el siguiente aviso, sondeo o regreso a la pestaña relee, a su ritmo, hasta
 * que todo se lea.
 */
export function huellaDeLoLeido(cliente: object, huella: string | null): string | null {
  return huboLecturaFallida(cliente) ? HUELLA_INCOMPLETA : huella;
}
