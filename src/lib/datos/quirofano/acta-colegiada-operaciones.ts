/**
 * Casos de uso del acta y del envío del enlace de la colegiada (E4C, 0992–0993) con el cliente que
 * se reciba: validan la forma, llaman a la base y traducen su error. No conocen Next (ni cookies ni
 * refresco): las acciones de `src/lib/servidor/quirofano/acta-colegiada.ts` les pasan el cliente de
 * la sesión. La base comprueba al moderador y que el ciclo o el acta son de SU unidad. La foto del
 * acta y el enlace público usan la clave de servicio y se quedan en la acción.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";

export type Fallo = { ok: false; error: string };
const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** «Generar anexo»: los cambios posteriores al cierre que aún no están en un anexo. */
export async function generarAnexo(
  cliente: ClienteSupabase,
  cicloId: string,
  clave: string,
): Promise<{ ok: true; id: string; numero: string } | Fallo> {
  if (!UUID.test(cicloId) || !UUID.test(clave)) return { ok: false, error: "Revisa los datos." };
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_generar_anexo", { p_ciclo: cicloId, p_clave: clave });
  if (error) {
    const codigo = codigoDeSqlstate(error.code);
    if (codigo === "sin_permiso") return { ok: false, error: "Solo el moderador genera el anexo." };
    if (codigo === "regla") return { ok: false, error: `${error.message}.` };
    if (codigo === "no_encontrado") return { ok: false, error: "Esa colegiada ya no existe." };
    return { ok: false, error: NO_SE_PUDO };
  }
  const r = data as { id: string; numero: string };
  return { ok: true, id: r.id, numero: r.numero };
}

export async function quitarFotoActa(
  cliente: ClienteSupabase,
  actaId: string,
): Promise<{ ok: true } | Fallo> {
  if (!UUID.test(actaId)) return { ok: false, error: "Revisa los datos." };
  const { error } = await cliente.schema("app").rpc("fn_quitar_foto_acta", { p_acta: actaId });
  if (error)
    return {
      ok: false,
      error: codigoDeSqlstate(error.code) === "sin_permiso" ? "Solo el moderador." : NO_SE_PUDO,
    };
  return { ok: true };
}

/** «Enviar solo al cerrar la colegiada». */
export async function envioAutomatico(
  cliente: ClienteSupabase,
  encendido: boolean,
): Promise<{ ok: true } | Fallo> {
  const { error } = await cliente
    .schema("app")
    .rpc("fn_enlace_envio_automatico", { p_encendido: encendido === true });
  if (error)
    return {
      ok: false,
      error: codigoDeSqlstate(error.code) === "sin_permiso" ? "Solo el moderador." : NO_SE_PUDO,
    };
  return { ok: true };
}
