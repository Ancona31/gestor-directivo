"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import { textoReglaDeFecha } from "@/lib/dominio/quirofano/mensajes-fecha";

/**
 * Publicar la programación de un día (Q3A, `app.fn_publicar_dia`). Solo el jefe y su suplente: lo
 * comprueba la base, que toma el servicio y la unidad de la sesión. Publicar otra vez sin cambios
 * no crea versión nueva (`nueva: false`). No refresca la pantalla.
 */
export type ResultadoPublicarAccion =
  { ok: true; version: number; nueva: boolean; cirugias: number } | { ok: false; mensaje: string };

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export async function publicarDiaAccion(fecha: string): Promise<ResultadoPublicarAccion> {
  if (typeof fecha !== "string" || !FECHA.test(fecha))
    return { ok: false, mensaje: "Revisa el día." };
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_publicar_dia", { p_fecha: fecha });
  if (error || !data) {
    if (error?.code === "42501")
      return {
        ok: false,
        mensaje: "Solo el jefe del servicio y su suplente publican la programación.",
      };
    if (error?.code === "P0001" || error?.code === "22023")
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
