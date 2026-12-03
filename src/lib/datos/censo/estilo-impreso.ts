/**
 * Estilo del censo impreso (0360): el de la jefatura y la última elección de quien llama. Con la
 * sesión de quien llama: la base decide el servicio y la persona; aquí no viaja ningún id.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Json } from "@/tipos/bd";
import {
  ESTILO_IMPRESO_FABRICA,
  estiloParaGuardar,
  normalizarEstiloImpreso,
  normalizarFilasPorPestana,
  type FilasPorPestana,
  type EstiloImpreso,
} from "@/lib/dominio/censo/opciones-impreso";

export interface EstiloImpresoGuardado {
  /** El que fijó el jefe (o el de fábrica). */
  servicio: EstiloImpreso;
  /** La última elección de quien llama; null = como la jefatura. */
  mio: EstiloImpreso | null;
  /** «Filas» de quien llama por pestaña (0430); null = lo de cada pestaña. */
  filas: FilasPorPestana | null;
  /** false sin persona en la sesión: no se recuerda la elección. */
  editable: boolean;
  /** Quien llama es el jefe del servicio. */
  jefe: boolean;
}

export const ESTILO_IMPRESO_SIN_GUARDAR: EstiloImpresoGuardado = {
  servicio: ESTILO_IMPRESO_FABRICA,
  mio: null,
  filas: null,
  editable: false,
  jefe: false,
};

export async function leerEstiloImpreso(cliente: ClienteSupabase): Promise<EstiloImpresoGuardado> {
  const { data, error } = await cliente.schema("app").rpc("fn_impreso_censo");
  if (error || !data || typeof data !== "object" || Array.isArray(data))
    return ESTILO_IMPRESO_SIN_GUARDAR;
  const d = data as Record<string, unknown>;
  const servicio = normalizarEstiloImpreso(d.servicio);
  return {
    servicio,
    mio: d.mio && typeof d.mio === "object" ? normalizarEstiloImpreso(d.mio, servicio) : null,
    filas: normalizarFilasPorPestana(d.filas),
    editable: d.editable === true,
    jefe: d.jefe === true,
  };
}

export class ErrorEstiloImpreso extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorEstiloImpreso";
  }
}

function error(e: { code?: string } | null): ErrorEstiloImpreso {
  if (e?.code === "42501") return new ErrorEstiloImpreso("Tu sesión no puede guardar este estilo.");
  if (e?.code === "22023") return new ErrorEstiloImpreso("Ese estilo no existe.");
  return new ErrorEstiloImpreso("No se pudo guardar el estilo. Revisa la conexión.");
}

/** La elección propia; null = «Como la jefatura». */
export async function guardarMiEstiloImpreso(
  cliente: ClienteSupabase,
  estilo: EstiloImpreso | null,
): Promise<void> {
  const { error: e } = await cliente.schema("app").rpc("fn_guardar_impreso_censo", {
    p_impreso: (estilo ? estiloParaGuardar(estilo) : null) as Json,
  });
  if (e) throw error(e);
}

/** El del servicio (solo el jefe; la base lo exige). null = el de fábrica. */
export async function configurarEstiloImpreso(
  cliente: ClienteSupabase,
  estilo: EstiloImpreso | null,
): Promise<EstiloImpreso> {
  const { data, error: e } = await cliente.schema("app").rpc("fn_configurar_impreso_censo", {
    p_impreso: (estilo ? estiloParaGuardar(estilo) : null) as Json,
  });
  if (e) throw error(e);
  return normalizarEstiloImpreso(data);
}

/** «Filas» propias por pestaña (0430); null = lo de cada pestaña. */
export async function guardarMisFilasImpreso(
  cliente: ClienteSupabase,
  filas: FilasPorPestana | null,
): Promise<void> {
  const { error: e } = await cliente
    .schema("app")
    .rpc("fn_guardar_filas_impreso", { p_filas: (filas ?? null) as Json });
  if (e) throw error(e);
}
