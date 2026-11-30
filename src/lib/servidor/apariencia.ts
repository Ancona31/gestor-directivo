"use server";

import { cookies } from "next/headers";
import {
  COOKIE_APARIENCIA,
  deFilaBase,
  OPCIONES_COOKIE_APARIENCIA,
  preferenciaValida,
  serializarApariencia,
  type PreferenciaApariencia,
} from "@/lib/apariencia/apariencia";
import { clienteServidor } from "@/lib/datos/servidor";

/**
 * Guarda la apariencia de quien llama (app.fn_guardar_apariencia, 0130) con su propia sesión,
 * sin la clave de servicio, y deja la cookie espejo igual a lo guardado. La base decide quién
 * puede: nunca en la computadora compartida del piso.
 */
export async function guardarApariencia(
  p: PreferenciaApariencia,
): Promise<{ ok: true; preferencia: PreferenciaApariencia } | { ok: false; error: string }> {
  if (!preferenciaValida(p)) return { ok: false, error: "Esa opción no existe." };
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_apariencia", {
    p_tema_claro: p.tema,
    p_intensidad: p.intensidad,
    p_apariencia: p.apariencia,
  });
  if (error) {
    return {
      ok: false,
      error:
        error.code === "42501"
          ? "El tema se guarda desde tu propio teléfono o tu cuenta, no en la computadora del piso."
          : "No se pudo guardar el tema. Revisa la conexión y vuelve a intentarlo.",
    };
  }
  const guardada = deFilaBase(data?.[0]);
  const almacen = await cookies();
  almacen.set(COOKIE_APARIENCIA, serializarApariencia(guardada), OPCIONES_COOKIE_APARIENCIA);
  return { ok: true, preferencia: guardada };
}
