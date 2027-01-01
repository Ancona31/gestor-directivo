"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { clienteServidor } from "@/lib/datos/servidor";
import { COOKIE_PERSONA, OPCIONES_COOKIE_PERSONA } from "@/lib/navegacion/pestana";
import { resumenDePersona } from "@/lib/servidor/persona-pestana";

/**
 * El dispositivo declara quién lo usa. app.declarar_personal valida en la base que la
 * sesión esté vigente y que la persona sea activa del mismo servicio; la elección queda
 * guardada en la sesión de dispositivo (no solo en el navegador).
 */
export async function declararPersonal(personalId: string): Promise<{ error: string }> {
  const cliente = await clienteServidor({ entrando: true });
  const { error } = await cliente.schema("app").rpc("declarar_personal", { personal: personalId });
  if (error) return { error: "No se pudo guardar. Vuelve a intentarlo." };
  // De quién es la pestaña desde ya; si esta respuesta no llega, lo dice el proxy en la que sigue.
  (await cookies()).set(COOKIE_PERSONA, resumenDePersona(personalId), OPCIONES_COOKIE_PERSONA);
  redirect("/inicio");
}
