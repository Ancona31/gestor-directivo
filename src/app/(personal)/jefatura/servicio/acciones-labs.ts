"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { errorCenso } from "@/lib/datos/censo/errores";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import {
  CLAVES_PARAMETRO,
  esClaveParametro,
  type ClaveCorte,
  type ClaveParametro,
  type UnidadPcr,
} from "@/lib/dominio/historico-labs";
import type { Resultado } from "../acciones";

/**
 * Rangos de laboratorio del servicio (0710; Ángel, 9 dic): rangos normales, cortes, unidad de la
 * PCR, los 5 de la tarjeta del pase y «Restaurar valores de fábrica». Solo el jefe y solo de su
 * servicio: la base (app.fn_configurar_*) es la barrera y toma el servicio de la sesión; aquí solo
 * se da un mensaje claro. Cambiar un rango no altera lo capturado: solo cómo se marca.
 */
async function llamar(nombre: string, args: Record<string, unknown>): Promise<Resultado<null>> {
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
  const rpc = cliente.schema("app").rpc as unknown as (
    n: string,
    a: unknown,
  ) => PromiseLike<{ error: { code?: string; message: string; hint?: string } | null }>;
  const { error } = await rpc.call(cliente.schema("app"), nombre, args);
  if (error) return { ok: false, error: errorCenso(error).message };
  refresh();
  return { ok: true, valor: null };
}

const finito = (x: number | null) => x === null || Number.isFinite(x);

export async function rangoLabAccion(
  clave: ClaveParametro,
  min: number | null,
  max: number | null,
): Promise<Resultado<null>> {
  if (!esClaveParametro(clave) || clave === "hb" || clave === "tsh")
    return { ok: false, error: "Ese laboratorio no tiene rango propio." };
  if (!finito(min) || !finito(max) || (min === null && max === null))
    return { ok: false, error: "Escribe al menos el mínimo o el máximo." };
  if (min !== null && max !== null && min >= max)
    return { ok: false, error: "El mínimo va antes que el máximo." };
  return llamar("fn_configurar_rango_lab", { p_clave: clave, p_minimo: min, p_maximo: max });
}

export async function corteLabAccion(clave: ClaveCorte, valor: number): Promise<Resultado<null>> {
  if (!Number.isFinite(valor)) return { ok: false, error: "Escribe un número." };
  return llamar("fn_configurar_corte_lab", { p_clave: clave, p_valor: valor });
}

export async function unidadPcrAccion(unidad: UnidadPcr): Promise<Resultado<null>> {
  if (unidad !== "mg/L" && unidad !== "mg/dL") return { ok: false, error: "Unidad no reconocida." };
  return llamar("fn_configurar_unidad_pcr", { p_unidad: unidad });
}

export async function labsDelPaseAccion(claves: ClaveParametro[]): Promise<Resultado<null>> {
  if (
    !Array.isArray(claves) ||
    claves.length !== 5 ||
    new Set(claves).size !== 5 ||
    !claves.every((k) => CLAVES_PARAMETRO.includes(k))
  )
    return { ok: false, error: "Elige cinco laboratorios distintos." };
  return llamar("fn_configurar_labs_del_pase", { p_claves: claves });
}

export async function restaurarLabsAccion(): Promise<Resultado<null>> {
  return llamar("fn_restaurar_rangos_lab", {});
}
