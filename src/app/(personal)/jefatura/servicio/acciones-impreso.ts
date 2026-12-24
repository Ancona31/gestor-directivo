"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { configurarEstiloImpreso, ErrorEstiloImpreso } from "@/lib/datos/censo/estilo-impreso";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { normalizarEstiloImpreso, type EstiloImpreso } from "@/lib/dominio/censo/opciones-impreso";
import type { Resultado } from "../acciones";

/**
 * Estilo, color y tamaño con que abre el modal de impresión del censo para todo el servicio
 * (entrevista del 2 dic, punto 36; 0360). Solo el jefe: la base (app.es_jefe) es la barrera; aquí
 * solo se valida contra las listas cerradas y se da un mensaje claro. null = de fábrica.
 */
export async function estiloImpresoAccion(estilo: unknown): Promise<Resultado<EstiloImpreso>> {
  const limpio = estilo === null ? null : normalizarEstiloImpreso(estilo);
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
  try {
    const valor = await configurarEstiloImpreso(cliente, limpio);
    refresh();
    return { ok: true, valor };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof ErrorEstiloImpreso ? e.message : "No se pudo guardar. Vuelve a intentarlo.",
    };
  }
}
