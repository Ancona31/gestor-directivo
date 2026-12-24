"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { errorCenso } from "@/lib/datos/censo/errores";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import type { Resultado } from "../acciones";

/**
 * Límite del archivo de censos del servicio (m1, 0691; de fábrica 500 MB). Solo avisa: la copia
 * diaria se sigue tomando aunque se pase. Solo el jefe y solo de su servicio: la base
 * (app.fn_configurar_limite_censos) es la barrera; aquí solo se da un mensaje claro.
 */
export async function limiteCensosAccion(mb: number): Promise<Resultado<number>> {
  if (!Number.isInteger(mb) || mb < 50 || mb > 50000)
    return { ok: false, error: "El límite va de 50 a 50 000 MB." };
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_configurar_limite_censos", { p_mb: mb });
  if (error) return { ok: false, error: errorCenso(error).message };
  refresh();
  return { ok: true, valor: Number(data) };
}
