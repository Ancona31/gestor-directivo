"use server";

import { headers } from "next/headers";
import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { describirEquipo } from "@/lib/acceso/equipo";
import { esPinJefe, MENSAJE_LARGO_PIN_JEFE } from "@/lib/acceso/pin-jefe";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import {
  MESES,
  textoMotivoDepuracion,
  textoTamano,
  type MotivoDepuracion,
} from "@/lib/dominio/historial-censos";
import { huellaEquipo } from "@/lib/servidor/equipo";
import type { Resultado } from "../acciones";

/**
 * Depurar el archivo de censos (m1, 0691; Ángel, 8 dic: «con candados»). La base es la barrera
 * (app.fn_depurar_censos: el servicio de la sesión, solo el jefe titular, PIN, «DEPURAR», solo lo ya
 * exportado y nunca los últimos 12 meses); aquí solo se da un mensaje claro. Del pedido llegan el
 * periodo, el PIN y la palabra; el servicio y la persona salen de la sesión. El equipo (para contar
 * los fallos del PIN como al entrar) es la cookie httpOnly de este navegador.
 */
export interface Depurado {
  copias: number;
  mensaje: string;
}

export type ResultadoDepurar =
  { ok: true; valor: Depurado } | { ok: false; error: string; motivo?: MotivoDepuracion };

function periodoEnPalabras(anio: number, mes: number | null): string {
  return mes === null ? `${anio}` : `${MESES[mes - 1]} de ${anio}`;
}

export async function depurarCensosAccion(
  anio: number,
  mes: number | null,
  pin: string,
  palabra: string,
): Promise<ResultadoDepurar> {
  if (!Number.isInteger(anio) || anio < 2000 || anio > 2999)
    return { ok: false, error: "Elige un mes o un año." };
  if (mes !== null && (!Number.isInteger(mes) || mes < 1 || mes > 12))
    return { ok: false, error: "Elige un mes o un año." };
  if (palabra.trim().toUpperCase() !== "DEPURAR")
    return { ok: false, motivo: "palabra", error: textoMotivoDepuracion("palabra") };
  if (!esPinJefe(pin)) return { ok: false, error: MENSAJE_LARGO_PIN_JEFE };
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
  try {
    const equipo = await huellaEquipo(true);
    const { data, error } = await cliente.schema("app").rpc("fn_depurar_censos", {
      p_anio: anio,
      p_mes: mes as number,
      p_pin: pin,
      p_palabra: palabra,
      p_equipo: equipo as string,
      p_descripcion: describirEquipo((await headers()).get("user-agent")),
    });
    if (error?.code === "42501")
      return { ok: false, error: "Solo el jefe depura los censos anteriores." };
    if (error) return { ok: false, error: "No se pudo depurar. Vuelve a intentarlo." };
    const r = (data ?? {}) as {
      ok?: boolean;
      motivo?: MotivoDepuracion;
      copias?: number;
      exportadas?: number;
      corte?: string;
      bytes?: number;
      restantes?: number | null;
    };
    if (!r.ok) {
      const motivo = r.motivo ?? "vacio";
      return { ok: false, motivo, error: textoMotivoDepuracion(motivo, r) };
    }
    refresh();
    const copias = Number(r.copias ?? 0);
    return {
      ok: true,
      valor: {
        copias,
        mensaje: `Se depuró ${periodoEnPalabras(anio, mes)}: ${copias === 1 ? "1 censo" : `${copias} censos`} (${textoTamano(Number(r.bytes ?? 0))}). Quedó registrado.`,
      },
    };
  } catch {
    return { ok: false, error: "No se pudo depurar. Vuelve a intentarlo." };
  }
}

/** Tras bajar un ZIP o un PDF: la pantalla vuelve a leer qué está exportado. */
export async function refrescarCensosAccion(): Promise<Resultado> {
  refresh();
  return { ok: true, valor: undefined };
}
