/**
 * El comprobante de cirugía solicitada que se lleva el paciente (1491), con el cliente de la sesión. La base decide quién lo
 * imprime (quien la mandó y la jefatura), hasta cuándo, y lo anota en la bitácora.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import {
  comprobanteDeLaBase,
  type ComprobanteDelPaciente,
} from "@/lib/dominio/quirofano/comprobante";

export type LecturaComprobante =
  | { ok: true; comprobante: ComprobanteDelPaciente }
  | { ok: false; codigo: "sin_permiso" | "no_encontrado" | "ya_no_pendiente" | "fallo" };

export async function leerComprobante(
  cliente: ClienteSupabase,
  solicitudId: string,
): Promise<LecturaComprobante> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_comprobante_externa", { p_solicitud: solicitudId });
  if (error) {
    const codigo = codigoDeSqlstate(error.code);
    return {
      ok: false,
      codigo:
        codigo === "sin_permiso" || codigo === "no_encontrado"
          ? codigo
          : codigo === "regla"
            ? "ya_no_pendiente"
            : "fallo",
    };
  }
  const comprobante = comprobanteDeLaBase(data);
  return comprobante ? { ok: true, comprobante } : { ok: false, codigo: "fallo" };
}
