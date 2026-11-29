/**
 * Configuración del censo: espejo de `app.censo_valores_de_fabrica()` y `app.config_censo()`
 * (0040_censo_tablas.sql). Los valores salen de las decisiones de Ángel del 28-nov-2026
 * (`docs/decisiones/2026-11-28-censo.md`); el jefe los sobrescribe en
 * `configuracion_servicio.banderas.censo`. La consulta del censo ya trae la configuración
 * vigente; aquí está la de fábrica y la normalización (misma regla que SQL: una sobrescritura
 * solo vale si es del mismo tipo que el valor de fábrica).
 */
import type { ViaIngreso } from "./tipos";

/** Presión del pendiente "a cargo de otro servicio" (pendiente de decidir con Ángel). */
export type PresionActualizacionDiaria = "aviso" | "insistente";

export interface ConfigCenso {
  /** g/dL: Hb en rojo por debajo; posquirúrgica: un solo aviso breve. */
  hb_baja: number;
  /** g/dL: Hb posquirúrgica por debajo → "valorar transfusión". */
  hb_transfusion: number;
  /** s: TP en rojo por arriba (bajo no es problema). */
  tp_prolongado_seg: number;
  /** /µL: plaquetas en rojo por debajo. */
  plaquetas_bajas: number;
  /** mg/dL: glucosa por arriba = no operable. */
  glucosa_no_operable: number;
  /** Años: por arriba (o con comorbilidad) requiere VPO y VPA. */
  edad_valoracion: number;
  /** ml: sangrado transquirúrgico por arriba sugiere Hb posquirúrgica. */
  sangrado_sugiere_hb_ml: number;
  /** Días: estancia prolongada por arriba. */
  estancia_prolongada_dias: number;
  /** Días en "listo para alta" antes de parpadear. */
  alerta_listo_alta_dias: number;
  /** Días en "en evolución" antes de parpadear. */
  alerta_en_evolucion_dias: number;
  /** Dos estancias activas del servicio no comparten cama. */
  cama_unica: boolean;
  actualizacion_diaria: PresionActualizacionDiaria | string;
  /** Vías que no generan protocolo prequirúrgico automático (de fábrica: ninguna). */
  vias_sin_protocolo: ViaIngreso[];
}

export const CONFIG_CENSO_FABRICA: Readonly<ConfigCenso> = Object.freeze({
  hb_baja: 10,
  hb_transfusion: 8,
  tp_prolongado_seg: 15,
  plaquetas_bajas: 150_000,
  glucosa_no_operable: 200,
  edad_valoracion: 45,
  sangrado_sugiere_hb_ml: 100,
  estancia_prolongada_dias: 7,
  alerta_listo_alta_dias: 1,
  alerta_en_evolucion_dias: 3,
  cama_unica: true,
  actualizacion_diaria: "aviso",
  vias_sin_protocolo: [],
});

function mismoTipo(fabrica: unknown, valor: unknown): boolean {
  if (Array.isArray(fabrica)) return Array.isArray(valor);
  return typeof valor === typeof fabrica && valor !== null;
}

/** Configuración desde lo que devuelve la base (o cualquier objeto parcial). */
export function normalizarConfig(entrada: unknown): ConfigCenso {
  const salida: Record<string, unknown> = { ...CONFIG_CENSO_FABRICA };
  if (entrada && typeof entrada === "object" && !Array.isArray(entrada)) {
    for (const [clave, fabrica] of Object.entries(CONFIG_CENSO_FABRICA)) {
      const valor = (entrada as Record<string, unknown>)[clave];
      if (mismoTipo(fabrica, valor)) salida[clave] = valor;
    }
  }
  return salida as unknown as ConfigCenso;
}
