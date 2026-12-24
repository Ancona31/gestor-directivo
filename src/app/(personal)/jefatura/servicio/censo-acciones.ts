"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { activarCama, altaCama, altaCamas, editarCama } from "@/lib/datos/censo/camas";
import {
  configurarAlertaPendientes,
  configurarVigenciaLabs,
  configurarTratanteModo,
  configurarUnidadesDestino,
  ErrorCenso,
  restituirEstancia,
} from "@/lib/datos/censo";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import type { ModoTratante } from "@/lib/dominio/censo";
import type { Resultado } from "../acciones";

/**
 * Cambios del censo que hace el jefe en Servicio: catálogo de camas, modo de asignación del
 * médico tratante y restitución de ingresos retirados o anulados. La base (app.es_jefe) es la
 * barrera; aquí solo se dan mensajes claros.
 */

const SIN_SESION = "Tu sesión de jefe terminó. Vuelve a entrar.";

async function comoJefe<T>(
  hacer: (cliente: Awaited<ReturnType<typeof clienteServidor>>) => Promise<T>,
): Promise<Resultado<T>> {
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: SIN_SESION };
  try {
    const valor = await hacer(cliente);
    refresh();
    return { ok: true, valor };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ErrorCenso ? e.message : "No se pudo guardar. Vuelve a intentarlo.",
    };
  }
}

/** Separa una lista pegada (renglones, comas, punto y coma o tabuladores) sin validar el número. */
function identificadores(texto: string): string[] {
  return [
    ...new Set(
      texto
        .split(/[\n,;\t]+/)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
}

/** Una o varias camas a la vez (pegando una lista). Devuelve cuántas quedaron activas. */
export async function altaCamasAccion(texto: string): Promise<Resultado<number>> {
  const ids = identificadores(texto);
  if (ids.length === 0) return { ok: false, error: "Escribe al menos una cama." };
  return comoJefe(async (c) => {
    if (ids.length === 1) {
      await altaCama(c, ids[0]);
      return 1;
    }
    return altaCamas(c, ids);
  });
}

export async function editarCamaAccion(camaId: string, identificador: string): Promise<Resultado> {
  const limpio = identificador.trim();
  if (!limpio) return { ok: false, error: "Escribe el identificador de la cama." };
  return comoJefe(async (c) => {
    await editarCama(c, camaId, limpio);
    return undefined;
  });
}

export async function activarCamaAccion(camaId: string, activa: boolean): Promise<Resultado> {
  return comoJefe(async (c) => {
    await activarCama(c, camaId, activa);
    return undefined;
  });
}

export async function modoTratanteAccion(modo: ModoTratante): Promise<Resultado<string>> {
  return comoJefe((c) => configurarTratanteModo(c, modo));
}

/** La lista completa de unidades de destino (traslados); la base quita vacíos y repetidos. */
export async function unidadesDestinoAccion(lista: string[]): Promise<Resultado<string[]>> {
  const limpia = lista.map((x) => x.trim().replace(/\s+/g, " ")).filter(Boolean);
  if (limpia.some((x) => x.length > 120))
    return { ok: false, error: "Cada nombre, hasta 120 caracteres." };
  if (limpia.length > 40) return { ok: false, error: "Hasta 40 unidades." };
  return comoJefe((c) => configurarUnidadesDestino(c, limpia));
}

export async function restituirAccion(estanciaId: string): Promise<Resultado> {
  return comoJefe(async (c) => {
    await restituirEstancia(c, estanciaId);
    return undefined;
  });
}

/** Horas sin resolver a partir de las cuales un pendiente es alerta (0142; 12 h a 30 días). */
export async function alertaPendientesAccion(horas: number): Promise<Resultado<number>> {
  if (!Number.isInteger(horas) || horas < 12 || horas > 720)
    return { ok: false, error: "El umbral va de 12 horas a 30 días." };
  return comoJefe((c) => configurarAlertaPendientes(c, horas));
}

/** Días de vigencia de los laboratorios prequirúrgicos desde la toma (0155; de 1 a 180). */
export async function vigenciaLabsAccion(dias: number): Promise<Resultado<number>> {
  if (!Number.isInteger(dias) || dias < 1 || dias > 180)
    return { ok: false, error: "La vigencia va de 1 a 180 días." };
  return comoJefe((c) => configurarVigenciaLabs(c, dias));
}
