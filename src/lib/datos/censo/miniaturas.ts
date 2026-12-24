import type { ClienteSupabase } from "@/lib/datos/cookies";
import { TOPE_ARCHIVOS_POR_PETICION } from "@/lib/archivos/ids";
import type { Miniaturas } from "@/lib/dominio/censo/miniaturas";
import { errorCenso } from "./errores";

export interface MiniaturasLeidas {
  miniaturas: Miniaturas;
  /** Fotos de antes: aún no se les hace la suya. */
  faltan: string[];
}

/**
 * Las miniaturas de estos archivos que la sesión puede ver (1302), cada una con su lectura «miniatura»
 * en la bitácora. Las que no tienen llegan como null.
 */
export async function verMiniaturas(
  cliente: ClienteSupabase,
  archivoIds: readonly string[],
): Promise<MiniaturasLeidas> {
  const ids = [...new Set(archivoIds)].slice(0, TOPE_ARCHIVOS_POR_PETICION);
  if (!ids.length) return { miniaturas: {}, faltan: [] };
  const { data, error } = await cliente.schema("app").rpc("fn_ver_miniaturas", { p_archivos: ids });
  if (error) throw errorCenso(error);
  const miniaturas: Miniaturas = Object.fromEntries(ids.map((id) => [id, null]));
  for (const m of data ?? [])
    if (m.contenido) miniaturas[m.archivo_id] = `data:${m.mime};base64,${m.contenido}`;
  return { miniaturas, faltan: (data ?? []).filter((m) => m.falta).map((m) => m.archivo_id) };
}
