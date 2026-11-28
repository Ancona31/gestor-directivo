"use server";

import { redirect } from "next/navigation";
import { clienteServidor } from "@/lib/datos/servidor";

/**
 * El dispositivo declara quién lo usa. app.declarar_personal valida en la base que la
 * sesión esté vigente y que la persona sea activa del mismo servicio; la elección queda
 * guardada en la sesión de dispositivo (no solo en el navegador).
 */
export async function declararPersonal(personalId: string): Promise<{ error: string }> {
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("declarar_personal", { personal: personalId });
  if (error) return { error: "No se pudo guardar. Vuelve a intentarlo." };
  redirect("/inicio");
}
