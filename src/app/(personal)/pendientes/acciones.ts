"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { ErrorCenso, fallaCenso } from "@/lib/datos/censo";
import { capturaConNombre, type ClienteDeCaptura } from "@/lib/datos/censo/exigir-captura";
import {
  aplazar,
  latido,
  leerVersionModo,
  soltarTanda,
  tomarTanda,
  type TandaTomada,
} from "@/lib/datos/pendientera";
import { decirNoSePudo } from "@/lib/datos/pendientera/no-se-pudo";
import { clienteServidor } from "@/lib/datos/servidor";
import type { Dispositivo, MotivoNoSePudoModo } from "@/lib/dominio/pendientera/tipos";
import type { Resultado } from "../_piso/acciones";
import type { RespuestaNoSePudo } from "../_piso/cola-de-no-se-pudo";

/**
 * Modo pendientes (0491) con la sesión de quien toca. La base decide el servicio, la persona y si
 * es residente; del cliente solo llegan los ids de lo que se tocó y las claves (de la tanda y de
 * idempotencia), que son UUID generados al tocar.
 */

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
const SIN_RED = "No se pudo guardar. Revisa la conexión y vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const notaCorta = (x: string | null) => x?.trim().slice(0, 140) || null;

const ids = (xs: unknown): string[] | null =>
  Array.isArray(xs) &&
  xs.length > 0 &&
  xs.length <= 12 &&
  xs.every((x) => typeof x === "string" && UUID.test(x))
    ? (xs as string[])
    : null;

async function hacer<T>(accion: (cliente: ClienteDeCaptura) => Promise<T>): Promise<Resultado<T>> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const valor = await accion(s.cliente);
    refresh();
    return { ok: true, valor };
  } catch (e) {
    if (e instanceof ErrorCenso) {
      if (e.codigo === "regla" || e.codigo === "no_encontrado" || e.codigo === "ya_hecho")
        refresh();
      return fallaCenso(e);
    }
    return { ok: false, error: SIN_RED };
  }
}

/** «Empezar»: la tanda es mía. Si otro ganó alguna, se dice quién (no es error). */
export async function tomarTandaAccion(
  pendientes: string[],
  tanda: string,
): Promise<Resultado<TandaTomada>> {
  const xs = ids(pendientes);
  if (!xs || !UUID.test(tanda))
    return { ok: false, error: "Esa tanda ya no está. Vuelve a intentarlo." };
  return hacer((c) => tomarTanda(c, xs, tanda));
}

/** Dejar la tanda: lo que queda vuelve a ofrecerse a todos. */
export async function soltarTandaAccion(pendientes: string[]): Promise<Resultado> {
  const xs = ids(pendientes);
  if (!xs) return { ok: true, valor: undefined };
  return hacer(async (c) => {
    await soltarTanda(c, xs);
    return undefined;
  });
}

/** «Más tarde». La antigüedad del pendiente no cambia. */
export async function masTardeAccion(a: {
  pendientes: string[];
  clave: string;
}): Promise<Resultado> {
  const xs = ids(a.pendientes);
  if (!xs || !UUID.test(a.clave)) return { ok: false, error: "Ese pendiente ya no está." };
  return hacer(async (c) => {
    await aplazar(c, {
      pendientes: xs,
      clase: "mas_tarde",
      motivo: null,
      nota: null,
      clave: a.clave,
    });
    return undefined;
  });
}

/** «No se pudo, porque…». Reintentarlo con la misma clave no lo guarda dos veces. */
export async function noSePudoComunAccion(a: {
  pendientes: string[];
  motivo: MotivoNoSePudoModo;
  nota: string | null;
  clave: string;
}): Promise<RespuestaNoSePudo> {
  const xs = ids(a.pendientes);
  if (!xs || !UUID.test(a.clave)) return { ok: false, error: "Ese pendiente ya no está." };
  const r = await hacer((c) => decirNoSePudo(c, { ...a, pendientes: xs, nota: notaCorta(a.nota) }));
  if (!r.ok || r.valor.guardado) return r;
  return { ...fallaCenso(r.valor.error), abiertos: r.valor.abiertos };
}

/**
 * Latido del modo (cada 30 s con la pestaña a la vista) y versión para el sondeo (cada 8 s): si
 * cambió, la pantalla pide datos frescos. Sin sesión: null. Lo del compañero se ve con unos 10 s
 * de retraso; sin websockets.
 */
export async function latidoModoAccion(dispositivo: Dispositivo): Promise<string | null> {
  if (dispositivo !== "telefono" && dispositivo !== "computadora") return null;
  try {
    return await latido(await clienteServidor(), dispositivo);
  } catch {
    return null;
  }
}

export async function versionModoAccion(): Promise<string | null> {
  try {
    return await leerVersionModo(await clienteServidor());
  } catch {
    return null;
  }
}
