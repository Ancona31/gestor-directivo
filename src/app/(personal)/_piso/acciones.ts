"use server";

import { refresh } from "next/cache";
import {
  anularPendiente,
  contestarAntecedente,
  corregirDiagnostico,
  crearPendiente,
  crearPendienteLibre,
  deshacerPendiente,
  ErrorCenso,
  leerCargaPorMedico,
  leerRegistroEstancia,
  marcarPendientesVistos,
  reasignarTratante,
  retirarPorError,
  type CargaPorMedico,
  marcarGrave,
  marcarPreparacion,
  resolverPendiente,
  type CambioRegistro,
} from "@/lib/datos/censo";
import { capturaConNombre, capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { detalleResidente } from "@/lib/dominio/guardias";
import {
  PREGUNTAS_ANTECEDENTE,
  complementoValido,
  type PreguntaAntecedente,
  type LadoDiagnostico,
  type MotivoAnulacion,
  type TareaPreparacion,
  type TipoPendiente,
} from "@/lib/dominio/censo";

/**
 * Operaciones de un toque de las pantallas del piso. Corren con la sesión de quien toca
 * (dispositivo del personal o jefe con su cuenta); la base (app.exigir_captura, RLS) es la
 * barrera. Cada una devuelve lo necesario para deshacerla y pide datos frescos al terminar.
 */

export type Resultado<T = undefined> =
  { ok: true; valor: T } | { ok: false; error: string; sesionVencida?: boolean };

const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";

async function conCaptura<T>(
  hacer: (
    cliente: NonNullable<Awaited<ReturnType<typeof capturaVigente>>>["cliente"],
  ) => Promise<T>,
  refrescar = true,
): Promise<Resultado<T>> {
  const s = await capturaConNombre();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const valor = await hacer(s.cliente);
    if (refrescar) refresh();
    return { ok: true, valor };
  } catch (e) {
    if (e instanceof ErrorCenso) {
      if (e.codigo === "conflicto_version") refresh();
      return { ok: false, error: e.message };
    }
    return { ok: false, error: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo." };
  }
}

/**
 * "R2 · Guardia A" de cada residente activo del servicio (vista personal_lista, con la RLS de
 * quien mira): lo que acompaña su nombre donde la ficha dice quién ingresó, quién lo cerró o el
 * tratante temporal. Solo lectura; no toca el censo.
 */
export async function leerDetallesPersonalAccion(): Promise<Resultado<Record<string, string>>> {
  return conCaptura(async (c) => {
    const { data, error } = await c
      .from("personal_lista")
      .select("id, tipo, grado, guardia")
      .eq("tipo", "residente");
    if (error) throw new Error(error.message);
    const detalles: Record<string, string> = {};
    for (const p of data ?? []) {
      const d = p.id ? detalleResidente(p.grado, p.guardia) : null;
      if (p.id && d) detalles[p.id] = d;
    }
    return detalles;
  }, false);
}

/** Resolver con un toque. Devuelve el encadenado ("¿ya se tomaron?") si se abrió. */
export async function resolverPendienteAccion(
  pendienteId: string,
): Promise<Resultado<{ siguiente: string | null }>> {
  return conCaptura(async (c) => {
    const r = await resolverPendiente(c, pendienteId);
    return { siguiente: r.siguiente ? r.siguiente.id : null };
  });
}

/**
 * Contestar una pregunta del ingreso desde la ficha o las listas (defecto D1): guarda la respuesta
 * donde la guarda el ingreso y cierra su pendiente. Sin respuesta no hay cierre (0310).
 */
export async function contestarPreguntaAccion(
  estanciaId: string,
  pregunta: PreguntaAntecedente,
  respuesta: string[],
): Promise<Resultado<{ nota: string }>> {
  if (
    !PREGUNTAS_ANTECEDENTE.includes(pregunta) ||
    !Array.isArray(respuesta) ||
    respuesta.some((x) => typeof x !== "string")
  )
    return { ok: false, error: "Elige una respuesta." };
  return conCaptura(async (c) => ({
    nota: (await contestarAntecedente(c, estanciaId, pregunta, respuesta)).nota,
  }));
}

export async function deshacerPendienteAccion(pendienteId: string): Promise<Resultado> {
  return conCaptura(async (c) => {
    await deshacerPendiente(c, pendienteId);
    return undefined;
  });
}

/**
 * Anular un pendiente agregado por error (0141): motivo de un toque u "otro" con texto. Quien lo
 * agregó, en sus primeros 10 minutos; después, solo el jefe. Lo decide la base.
 */
export async function anularPendienteAccion(
  pendienteId: string,
  motivo: MotivoAnulacion,
  detalle?: string,
): Promise<Resultado> {
  const texto = detalle?.trim().replace(/\s+/g, " ");
  if (motivo === "otro" && !texto) return { ok: false, error: "Escribe el motivo." };
  return conCaptura(async (c) => {
    await anularPendiente(c, pendienteId, motivo, motivo === "otro" ? texto : undefined);
    return undefined;
  });
}

export async function crearPendienteAccion(
  estanciaId: string,
  tipo: TipoPendiente,
): Promise<Resultado<{ id: string }>> {
  return conCaptura(async (c) => ({ id: (await crearPendiente(c, estanciaId, tipo)).id }));
}

export async function marcarPreparacionAccion(
  cirugiaId: string,
  tarea: TareaPreparacion,
  hecho: boolean,
): Promise<Resultado> {
  return conCaptura(async (c) => {
    await marcarPreparacion(c, cirugiaId, tarea, hecho);
    return undefined;
  });
}

/** Marcar grave exige motivo; quitarlo, no (queda en la bitácora a nombre de quien lo quita). */
export async function marcarGraveAccion(
  estanciaId: string,
  grave: boolean,
  motivo?: string,
): Promise<Resultado> {
  const limpio = motivo?.trim();
  if (grave && !limpio) return { ok: false, error: "Escribe el motivo." };
  return conCaptura(async (c) => {
    await marcarGrave(c, estanciaId, grave, limpio);
    return undefined;
  });
}

/**
 * Corregir el diagnóstico desde la ficha: código CIE-10 y complemento (obligatorio). Mismos
 * permisos de captura que el resto de la ficha; la base lo deja en la auditoría y cierra los
 * pendientes de diagnóstico.
 */
export async function corregirDiagnosticoAccion(
  estanciaId: string,
  d: { cie10: string | null; complemento: string; lado: LadoDiagnostico | null; version?: number },
): Promise<Resultado<{ cambio: boolean }>> {
  const complemento = String(d?.complemento ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!complementoValido(complemento))
    return { ok: false, error: "Escribe el complemento diagnóstico." };
  return conCaptura(async (c) => {
    const r = await corregirDiagnostico(c, estanciaId, {
      cie10: d.cie10 ? String(d.cie10) : null,
      complemento,
      lado: d.lado ?? null,
      version: typeof d.version === "number" ? d.version : undefined,
    });
    return { cambio: r.cambio };
  });
}

/** Registro de cambios de la ficha ("Más"); solo lectura, no refresca. */
export async function leerRegistroAccion(estanciaId: string): Promise<Resultado<CambioRegistro[]>> {
  return conCaptura((c) => leerRegistroEstancia(c, estanciaId), false);
}

/** Pendiente de texto libre ("Solicitar interconsulta a Hematología"); del jefe si lo crea él. */
export async function crearPendienteLibreAccion(
  estanciaId: string,
  texto: string,
): Promise<Resultado<{ id: string }>> {
  const limpio = texto.trim();
  if (!limpio) return { ok: false, error: "Escribe el pendiente." };
  return conCaptura(async (c) => ({ id: (await crearPendienteLibre(c, estanciaId, limpio)).id }));
}

/**
 * Al abrir la ficha: los pendientes nuevos que puso otra persona quedan vistos. La ficha conserva
 * en pantalla la marca de lo que era nuevo al abrirla.
 */
export async function marcarVistosAccion(estanciaId: string): Promise<Resultado<number>> {
  return conCaptura((c) => marcarPendientesVistos(c, estanciaId));
}

/** Solo el jefe (la base lo exige): carga actual de cada médico de base para reasignar. */
export async function leerCargaAccion(): Promise<Resultado<CargaPorMedico>> {
  return conCaptura((c) => leerCargaPorMedico(c), false);
}

/** Solo el jefe: reasignar el médico tratante (no mueve el rol). */
export async function reasignarAccion(estanciaId: string, medicoId: string): Promise<Resultado> {
  return conCaptura(async (c) => {
    await reasignarTratante(c, estanciaId, medicoId);
    return undefined;
  });
}

/** Solo el jefe, con motivo: retira al paciente del censo por error (reversible desde Jefatura). */
export async function retirarPorErrorAccion(
  estanciaId: string,
  motivo: string,
): Promise<Resultado> {
  const limpio = motivo.trim();
  if (!limpio) return { ok: false, error: "Escribe el motivo." };
  return conCaptura(async (c) => {
    await retirarPorError(c, estanciaId, limpio);
    return undefined;
  });
}
