"use server";

import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { capturaVigente } from "@/lib/datos/censo/exigir-captura";
import {
  AVISO_HOJA_QUIRURGICA,
  AVISO_VALE_DE_MATERIAL,
  camposFijos,
  contenidoInicial,
  esFormato,
  esFormatoRetirado,
  resumenContenido,
  seEmite,
  type CatalogosFormato,
  type Contenido,
  type Formato,
} from "@/lib/dominio/formatos";
import {
  ErrorFormato,
  leerCatalogos,
  leerDatosFormato,
  leerPendienteDeFormato,
} from "@/lib/servidor/formatos";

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
  /**
   * Desde «Formatos»: lo que implica cada pendiente por pedir que podría ser de esta hoja, por su id.
   * Con ello la pantalla sabe cuál avanza lo que se va marcando (`queAvanza`).
   */
  implica: Record<string, Contenido>;
  /**
   * Lo que la hoja toma fijo del paciente y no se edita (`camposFijos`, 1137): el diagnóstico y,
   * con cirugía, el procedimiento proyectado. El servidor lo vuelve a poner al dibujar y al emitir.
   */
  fijos: { diagnostico?: string; procedimiento?: string };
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
  candidatos: unknown = [],
): Promise<Resultado<Preparado>> {
  if (typeof estanciaId !== "string" || !UUID.test(estanciaId) || !esFormato(formato))
    return { ok: false, error: "No se entendió qué imprimir." };
  // La hoja quirúrgica de Piso se retiró (Q3A): la única es la de Quirófano.
  if (esFormatoRetirado(formato)) return { ok: false, error: AVISO_HOJA_QUIRURGICA };
  if (!seEmite(formato)) return { ok: false, error: AVISO_VALE_DE_MATERIAL };
  const s = await capturaVigente();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return SIN_SESION;
  try {
    const pendiente =
      typeof pendienteId === "string" && UUID.test(pendienteId)
        ? await leerPendienteDeFormato(s.cliente, estanciaId, pendienteId, formato)
        : null;
    const ids = (Array.isArray(candidatos) ? candidatos : [])
      .filter((x): x is string => typeof x === "string" && UUID.test(x))
      .slice(0, 30);
    const [datos, catalogos, posibles] = await Promise.all([
      leerDatosFormato(s.cliente, estanciaId),
      leerCatalogos(s.cliente),
      Promise.all(ids.map((id) => leerPendienteDeFormato(s.cliente, estanciaId, id, formato))),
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
        implica: Object.fromEntries(
          posibles.flatMap((x) =>
            x ? [[x.id, contenidoInicial(formato, datos, catalogos, x) as Contenido]] : [],
          ),
        ),
        fijos: camposFijos(formato, datos),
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
        },
      ];
    }),
  };
}
