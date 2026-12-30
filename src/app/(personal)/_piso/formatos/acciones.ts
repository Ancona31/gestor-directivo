"use server";

import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import { esFormato, resumenContenido, type Formato } from "@/lib/dominio/formatos";
import { ErrorFormato } from "@/lib/servidor/formatos";
import { prepararFormato, type Preparado } from "@/lib/servidor/preparar-formato";

type Resultado<T> = { ok: true; valor: T } | { ok: false; error: string; sesionVencida?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIN_SESION = {
  ok: false as const,
  error: "Tu sesión terminó. Vuelve a entrar.",
  sesionVencida: true,
};

/** Con qué abre la hoja de captura (`prepararFormato`), con la sesión de quien llama. */
export async function prepararFormatoAccion(
  estanciaId: string,
  formato: Formato,
  pendienteId?: string | null,
): Promise<Resultado<Preparado>> {
  const s = await capturaVigente();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return SIN_SESION;
  try {
    return { ok: true, valor: await prepararFormato(s.cliente, estanciaId, formato, pendienteId) };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ErrorFormato ? e.message : "No se pudo preparar la hoja.",
    };
  }
}

export interface HojaEmitida {
  id: string;
  formato: Formato;
  folio: number;
  emitidoEn: string;
  emitidoPor: string | null;
  reimpresiones: number;
  resumen: string;
  /** El folio de la que salió en su lugar: esta ya no vale. */
  reemplazadaPor: number | null;
}

/** Las hojas emitidas del paciente (originales), para reimprimir desde «Formatos». */
export async function hojasEmitidasAccion(estanciaId: unknown): Promise<Resultado<HojaEmitida[]>> {
  if (typeof estanciaId !== "string" || !UUID.test(estanciaId))
    return { ok: false, error: "Paciente desconocido." };
  const s = await capturaVigente();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return SIN_SESION;
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_formatos_de_estancia", { p_estancia: estanciaId });
  if (error) return { ok: false, error: "No se pudieron leer las hojas emitidas." };
  const lista = Array.isArray(data) ? data : [];
  return {
    ok: true,
    valor: lista.flatMap((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      if (!esFormato(o.formato) || typeof o.id !== "string") return [];
      return [
        {
          id: o.id,
          formato: o.formato,
          folio: Number(o.folio) || 0,
          emitidoEn: String(o.emitido_en ?? ""),
          emitidoPor: typeof o.emitido_por === "string" ? o.emitido_por : null,
          reimpresiones: Number(o.reimpresiones) || 0,
          resumen: resumenContenido(o.formato, o.contenido),
          reemplazadaPor: Number(o.reemplazada_por) || null,
        },
      ];
    }),
  };
}
