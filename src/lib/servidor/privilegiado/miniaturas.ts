import type { ClienteSupabase } from "@/lib/datos/cookies";
import { hacerMiniatura } from "@/lib/servidor/miniatura";
import { clientePrivilegiado } from "./cliente";

/**
 * Las miniaturas de las fotos adjuntas (1304) con la clave de servicio: solo se guardan aquí. Verlas es
 * con la sesión (lib/datos/censo/miniaturas.ts).
 */

/**
 * Las fotos adjuntas a un paciente; ni PDF, ni cartillas, ni nada del servicio. Lo dice la ruta, que fija
 * la base (<servicio>/<tipo>/<año>/<mes>/<id>.<ext>): la clave del servidor no lee más columnas (0102).
 */
export const llevaMiniatura = (a: { ruta: string }) =>
  /^[^/]+\/(estudio|documento)\/.+\.(jpg|png|webp)$/.test(a.ruta);

/** La hace y la guarda. Nunca truena: sin miniatura, la foto se ve como siempre. */
export async function guardarMiniatura(
  bd: ReturnType<typeof clientePrivilegiado>,
  archivoId: string,
  contenido: Uint8Array,
): Promise<void> {
  try {
    const mini = await hacerMiniatura(contenido);
    // Sin contenido queda anotado que no se pudo, para no volver a intentarlo en cada vista.
    const { error } = await bd.schema("app").rpc("fn_guardar_miniatura", {
      p_archivo: archivoId,
      p_contenido: (mini && `\\x${mini.toString("hex")}`) as string,
    });
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error(`[miniaturas] no se guardó: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** En camino en este servidor, para no hacer dos veces la misma. */
const enCurso = new Set<string>();
/** Por vuelta: las demás se hacen la siguiente vez que alguien las vea. */
const TOPE_POR_VUELTA = 6;

/**
 * Las de fotos de antes, la primera vez que alguien las ve; se llama con la respuesta ya enviada. La
 * sesión decide primero: solo entran los archivos que quien mira puede leer (RLS).
 */
export async function hacerMiniaturasFaltantes(
  cliente: ClienteSupabase,
  archivoIds: readonly string[],
): Promise<void> {
  const ids = archivoIds.filter((id) => !enCurso.has(id)).slice(0, TOPE_POR_VUELTA);
  if (!ids.length) return;
  for (const id of ids) enCurso.add(id);
  try {
    const { data } = await cliente
      .from("archivos")
      .select("id, bucket, ruta")
      .in("id", ids)
      .not("subido_en", "is", null)
      .is("anulado_en", null);
    const visibles = (data ?? []).filter(llevaMiniatura);
    if (!visibles.length) return;
    const bd = clientePrivilegiado();
    // De una en una: no le quita la máquina a quien está esperando.
    for (const a of visibles) {
      const { data: objeto } = await bd.storage.from(a.bucket).download(a.ruta);
      if (objeto) await guardarMiniatura(bd, a.id, new Uint8Array(await objeto.arrayBuffer()));
    }
  } catch (e) {
    console.error(`[miniaturas] fallaron: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    for (const id of ids) enCurso.delete(id);
  }
}
