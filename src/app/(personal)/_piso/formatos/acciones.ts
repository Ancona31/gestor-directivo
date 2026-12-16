"use server";

import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import {
  AVISO_HOJA_QUIRURGICA,
  contenidoInicial,
  esFormato,
  esFormatoRetirado,
  pendienteAdmiteFormato,
  resumenContenido,
  type CatalogosFormato,
  type Contenido,
  type Formato,
  type PendienteDeFormato,
} from "@/lib/dominio/formatos";
import { redaccionDelHilo } from "@/lib/dominio/censo/hilo";
import { leerHilos } from "@/lib/datos/censo/lectura";
import { ErrorFormato, leerCatalogos, leerDatosFormato } from "@/lib/servidor/formatos";

type Resultado<T> = { ok: true; valor: T } | { ok: false; error: string; sesionVencida?: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIN_SESION = {
  ok: false as const,
  error: "Tu sesión terminó. Vuelve a entrar.",
  sesionVencida: true,
};

export interface Preparado {
  formato: Formato;
  contenido: Contenido;
  catalogos: Pick<CatalogosFormato, "laboratorio">;
  /** Lo que Argus ya sabe, para el encabezado de la hoja de captura. */
  paciente: { nombre: string; cama: string | null; edad: number | null; diagnostico: string };
  /** Hay cirugía en curso (consentimiento, hoja quirúrgica, vale). */
  conCirugia: boolean;
}

/**
 * Lo que la hoja de captura trae marcado de entrada: según el pendiente que la originó, el
 * catálogo del servicio y lo que ya está en la ficha. Con la sesión de quien llama; el pendiente
 * se busca en el paciente (la RLS limita al servicio de la sesión).
 */
export async function prepararFormatoAccion(
  estanciaId: unknown,
  formato: unknown,
  pendienteId: unknown,
): Promise<Resultado<Preparado>> {
  if (typeof estanciaId !== "string" || !UUID.test(estanciaId) || !esFormato(formato))
    return { ok: false, error: "No se entendió qué imprimir." };
  // La hoja quirúrgica de Piso se retiró (Q3A): la única es la de Quirófano.
  if (esFormatoRetirado(formato)) return { ok: false, error: AVISO_HOJA_QUIRURGICA };
  const s = await capturaVigente();
  if (!s) return SIN_SESION;
  try {
    let pendiente: PendienteDeFormato | null = null;
    if (typeof pendienteId === "string" && UUID.test(pendienteId)) {
      const { data } = await s.cliente
        .from("pendientes")
        .select("id, tipo, descripcion, datos")
        .eq("id", pendienteId)
        .eq("estancia_id", estanciaId)
        .maybeSingle();
      if (data && pendienteAdmiteFormato(data.tipo, formato)) {
        // Del hilo de una VPO/VPA viva (0462): la 4-30-200 ya redactada (revaloración, eco…).
        const delHilo =
          ["vpo", "vpa", "interconsulta", "estudio_gabinete"].includes(data.tipo) &&
          formato === "servicios"
            ? redaccionDelHilo(
                {
                  tipo: data.tipo,
                  descripcion: data.descripcion,
                  datos: (data.datos ?? {}) as Record<string, unknown>,
                },
                (await leerHilos(s.cliente)).nodos.get(data.id),
              )
            : null;
        pendiente = {
          id: data.id,
          tipo: data.tipo,
          descripcion: data.descripcion,
          // Servicio y ámbito de la interconsulta, texto escrito, paquetes de donación (u2).
          datos: (data.datos ?? {}) as Record<string, unknown>,
          para: delHilo?.para,
          motivo: delHilo?.motivo,
        };
      }
    }
    const [datos, catalogos] = await Promise.all([
      leerDatosFormato(s.cliente, estanciaId),
      leerCatalogos(s.cliente),
    ]);
    return {
      ok: true,
      valor: {
        formato,
        contenido: contenidoInicial(formato, datos, catalogos, pendiente),
        catalogos: { laboratorio: catalogos.laboratorio },
        paciente: {
          nombre: datos.paciente.nombre,
          cama: datos.estancia.cama,
          edad: datos.paciente.edad,
          diagnostico: datos.estancia.diagnosticoTexto ?? "",
        },
        conCirugia: Boolean(datos.cirugia),
      },
    };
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
}

/** Las hojas emitidas del paciente (originales), para reimprimir desde «Formatos». */
export async function hojasEmitidasAccion(estanciaId: unknown): Promise<Resultado<HojaEmitida[]>> {
  if (typeof estanciaId !== "string" || !UUID.test(estanciaId))
    return { ok: false, error: "Paciente desconocido." };
  const s = await capturaVigente();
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
        },
      ];
    }),
  };
}
