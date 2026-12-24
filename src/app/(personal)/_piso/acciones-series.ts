"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { ErrorCenso } from "@/lib/datos/censo";
import { capturaConNombre, capturaVigente } from "@/lib/datos/censo/exigir-captura";
import {
  cambiarSerie,
  crearSerie,
  leerSeriesDeEstancia,
  leerSeriesDelPiso,
  type AccionSerie,
} from "@/lib/datos/series";
import { armarPedido, type PedidoPendiente } from "@/lib/dominio/censo";
import {
  faltaEnOpciones,
  FRECUENCIAS,
  type FrecuenciaSerie,
  type OpcionesSerie,
  type ResumenSerie,
} from "@/lib/dominio/pendientes-recurrentes";
import type { Resultado } from "./acciones";

/**
 * Pendientes recurrentes (0599; Ángel, 5 dic). «Se repite» en «Agregar pendiente»: lo pide el jefe,
 * el médico de base o el residente; el jefe y el médico de base pueden asignarlo a un residente y
 * el jefe marcarlo prioritario. Del cliente solo llegan el pedido, las opciones y ids: la base
 * decide el papel, el servicio, la hora y el periodo.
 */

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
const SIN_RED = "No se pudo guardar. Revisa la conexión y vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function falla(e: unknown): { ok: false; error: string } {
  return { ok: false, error: e instanceof ErrorCenso ? e.message : SIN_RED };
}

export async function crearSerieAccion(
  estanciaId: string,
  pedido: PedidoPendiente,
  opciones: OpcionesSerie,
  quien: { para: string | null; prioritario: boolean },
  clave: string,
): Promise<Resultado<{ serieId: string; pendienteId: string | null; texto: string }>> {
  const armado = armarPedido(pedido);
  if (!armado.ok) return { ok: false, error: armado.error };
  if (!FRECUENCIAS.includes(opciones.frecuencia))
    return { ok: false, error: "Elige cada cuánto se repite" };
  const falta = faltaEnOpciones(opciones);
  if (falta) return { ok: false, error: falta };
  if (quien.para !== null && !UUID.test(quien.para))
    return { ok: false, error: "Elige un residente" };
  const { nombre, ...que } = armado.valor;
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const r = await crearSerie(s.cliente, estanciaId, que, opciones, {
      para: quien.para,
      prioritario: quien.prioritario,
      clave: UUID.test(clave) ? clave : undefined,
    });
    refresh();
    return { ok: true, valor: { serieId: r.serieId, pendienteId: r.pendienteId, texto: nombre } };
  } catch (e) {
    return falla(e);
  }
}

export async function cambiarSerieAccion(
  serieId: string,
  accion: AccionSerie,
  frecuencia: FrecuenciaSerie | null,
  clave: string,
): Promise<Resultado> {
  if (!UUID.test(serieId)) return { ok: false, error: "Serie no encontrada" };
  if (!["pausar", "reanudar", "frecuencia", "terminar"].includes(accion))
    return { ok: false, error: "Acción inválida" };
  if (accion === "frecuencia" && (!frecuencia || !FRECUENCIAS.includes(frecuencia)))
    return { ok: false, error: "Elige la nueva frecuencia" };
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    await cambiarSerie(s.cliente, serieId, accion, {
      frecuencia: frecuencia ?? undefined,
      clave: UUID.test(clave) ? clave : undefined,
    });
    refresh();
    return { ok: true, valor: undefined };
  } catch (e) {
    return falla(e);
  }
}

/** La tira de la ficha (solo lectura; pone al día antes de leer). */
export async function seriesDeEstanciaAccion(estanciaId: string): Promise<ResumenSerie[] | null> {
  if (!UUID.test(estanciaId)) return null;
  const s = await capturaVigente();
  if (!s || s === SIN_COMPROBAR) return null;
  return leerSeriesDeEstancia(s.cliente, estanciaId).catch(() => null);
}

/** Las series vivas del piso (marcas del pase y del censo, tablero del jefe). */
export async function seriesDelPisoAccion(): Promise<ResumenSerie[] | null> {
  const s = await capturaVigente();
  if (!s || s === SIN_COMPROBAR) return null;
  return leerSeriesDelPiso(s.cliente).catch(() => null);
}
