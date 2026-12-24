import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Miniaturas } from "@/lib/dominio/censo/miniaturas";
import {
  evidenciaDelPase,
  tiraDeEvidencia,
  type DatosEvidencia,
} from "@/lib/dominio/pase/evidencia";
import { leerAdjuntos, leerEvolucionDeFotos, leerUltimoPase } from "./adjuntos";

/**
 * «Evidencia reciente» de la tarjeta del pase (n2): los adjuntos del internamiento, sus series con foto y
 * desde cuándo cuenta «Desde el último pase». Si no llegan las series o el último pase, la tira se arma
 * con lo que haya. Con `ver` (solo la tarjeta que se está viendo), también las miniaturas de su tira:
 * verlas queda en la bitácora, así que las de las tarjetas vecinas no se piden.
 */
export async function leerEvidenciaDelPase(
  cliente: ClienteSupabase,
  estanciaId: string,
  { ver }: { ver?: (archivoIds: string[]) => Promise<Miniaturas> } = {},
): Promise<DatosEvidencia & { miniaturas: Miniaturas }> {
  const [adjuntos, evolucion, ultimoPase] = await Promise.all([
    leerAdjuntos(cliente, estanciaId),
    leerEvolucionDeFotos(cliente, estanciaId).catch(() => null),
    leerUltimoPase(cliente, estanciaId).catch(() => null),
  ]);
  const datos = { adjuntos, evolucion, ultimoPase };
  // Sin la evolución no se sabe el día del servicio: la tarjeta pide las suyas.
  if (!ver || !evolucion) return { ...datos, miniaturas: {} };
  const { visibles } = tiraDeEvidencia(evidenciaDelPase(datos, evolucion));
  const fotos = visibles.map((e) => e.adjunto).filter((a) => a.mime.startsWith("image/"));
  const miniaturas = await ver(fotos.map((a) => a.archivo_id)).catch(() => ({}));
  return { ...datos, miniaturas };
}
