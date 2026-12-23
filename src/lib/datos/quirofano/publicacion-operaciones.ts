/**
 * Caso de uso de publicar la programación de un día (Q3A, `app.fn_publicar_dia`) con el cliente que
 * se reciba: valida la fecha, llama a la base y traduce su error. No conoce Next (ni cookies ni
 * refresco): la acción de `src/lib/servidor/quirofano/publicar.ts` le pasa el cliente de la sesión.
 * La base decide quién puede (jefe y suplente) y toma el servicio y la unidad de la sesión.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { textoReglaDeFecha } from "@/lib/dominio/quirofano/mensajes-fecha";

export type ResultadoPublicarAccion =
  { ok: true; version: number; nueva: boolean; cirugias: number } | { ok: false; mensaje: string };

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export async function publicarDia(
  cliente: ClienteSupabase,
  fecha: string,
): Promise<ResultadoPublicarAccion> {
  if (typeof fecha !== "string" || !FECHA.test(fecha))
    return { ok: false, mensaje: "Revisa el día." };
  const { data, error } = await cliente.schema("app").rpc("fn_publicar_dia", { p_fecha: fecha });
  if (error || !data) {
    const codigo = codigoDeSqlstate(error?.code);
    if (codigo === "sin_permiso")
      return {
        ok: false,
        mensaje: "Solo el jefe del servicio y su suplente publican la programación.",
      };
    if (error && (codigo === "regla" || codigo === "dato_invalido"))
      return {
        ok: false,
        mensaje:
          textoReglaDeFecha(error.hint, error.message) ?? (error.message || "No se pudo publicar."),
      };
    return { ok: false, mensaje: "No se pudo publicar. Vuelve a intentarlo." };
  }
  const d = data as { version?: number; nueva?: boolean; cirugias?: number };
  return {
    ok: true,
    version: Number(d.version ?? 1),
    nueva: d.nueva === true,
    cirugias: Number(d.cirugias ?? 0),
  };
}
