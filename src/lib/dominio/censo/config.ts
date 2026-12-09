/**
 * Configuración del censo: espejo de `app.censo_valores_de_fabrica()` y `app.config_censo()`
 * (0040_censo_tablas.sql). Los valores salen de las decisiones de Ángel del 28-nov-2026
 * (`docs/decisiones/2026-11-28-censo.md` y `2026-11-29-embudos.md`); el jefe los sobrescribe en
 * `configuracion_servicio.banderas.censo`. La consulta del censo ya trae la configuración
 * vigente; aquí está la de fábrica y la normalización (misma regla que SQL: una sobrescritura
 * solo vale si es del mismo tipo que el valor de fábrica).
 */
import {
  COLUMNAS_APAGADAS_FABRICA,
  COLUMNAS_ORDENABLES,
  normalizarApagadas,
  normalizarOrden,
  type ColumnaOrdenable,
} from "./columnas";
import type { LimitesGlucosa } from "../glucosa";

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
  /**
   * mg/dL: glucosa por arriba = rojo, descontrol metabólico y no operable (0711: 190). Es también el
   * tope de la banda amarilla (`glucosa.ts`).
   */
  glucosa_no_operable: number;
  /**
   * mg/dL: mínimo del normal de la glucosa (debajo, hipoglucemia). De solo lectura: la base lo
   * resuelve desde el rango de la glucosa del servicio (app.glucosa_normal, 0711).
   */
  glucosa_normal_min: number;
  /** mg/dL: máximo del normal de la glucosa (arriba y hasta `glucosa_no_operable`, alerta). */
  glucosa_normal_max: number;
  /** Años: por arriba (o con comorbilidad) requiere VPO. La VPA va con todo protocolo (0598). */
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
  /** mUI/L: TSH por debajo → amarillo. */
  tsh_baja: number;
  /** mUI/L: TSH por arriba → amarillo. */
  tsh_alta: number;
  /** mUI/L: TSH por arriba → rojo (probable hipotiroidismo sin control). */
  tsh_critica: number;
  /** Prefijos CIE-10 de cirugía mayor (Hb de control posquirúrgica). */
  hb_control_cie10: string[];
  /** Prefijos CIE-10 en que se sugiere ambulancia al egreso. */
  ambulancia_cie10: string[];
  /**
   * Cómo se asigna el tratante en ingresos que no son posquirúrgicos (consulta externa conserva su
   * regla; un reingreso, como cualquiera): quien_ingresa (por omisión), rol_al_ingresar o
   * rol_al_asignar_cama.
   */
  tratante_modo: ModoTratante | string;
  /** Minutos en que quien ingresó (o el jefe) puede anular el ingreso. */
  anular_ingreso_min: number;
  /** Adjuntos vivos (estudios y documentos) por internamiento (0077). */
  adjuntos_max_por_estancia: number;
  /** Megabytes vivos de adjuntos por internamiento (0077). */
  adjuntos_mb_por_estancia: number;
  /**
   * Unidades de destino de los traslados (traslado a otra unidad y egreso por traslado) que teclea
   * el jefe en Jefatura › Servicio (0093). Vacía de fábrica; siempre se ofrece además "Otra".
   */
  unidades_destino: string[];
  /**
   * Horas sin resolver a partir de las cuales un pendiente es alerta (0142; de fábrica 72). Lo
   * cambia el jefe en Configuración › Servicio. La regla está en `pasaDelUmbral` (antiguedad.ts).
   */
  alerta_pendiente_horas: number;
  /**
   * Horas fuera de la unidad a partir de las cuales se resalta (0166; de fábrica 8). Lo cambia el
   * jefe en Configuración › Servicio. Regla: `fueraPasaDelUmbral` (fuera.ts).
   */
  fuera_alerta_horas: number;
  /**
   * Horas esperando cama (en Urgencias) a partir de las cuales se resalta (0193; de fábrica 8). Lo
   * cambia el jefe en Configuración › Servicio. Regla: `esperaPasaDelUmbral` (espera.ts).
   */
  espera_cama_alerta_horas: number;
  /**
   * Días de vigencia de los laboratorios prequirúrgicos desde la fecha de toma (0152/0155; de
   * fábrica 30). Lo cambia el jefe en Configuración › Servicio. Regla: `diasRestantesLab`
   * (vigencia.ts), espejo de app.lab_dias_restantes.
   */
  vigencia_labs_dias: number;
  /**
   * Orden de las columnas del censo (0206; lo dicta solo el jefe): uno para el servicio, el mismo
   * en pantalla y en el impreso; la cama va fija al inicio y no entra aquí. Reglas: columnas.ts.
   */
  orden_columnas: ColumnaOrdenable[];
  /**
   * Columnas que el jefe apagó para todo el servicio (0218; de fábrica solo «#»): no salen en la
   * pantalla de nadie ni en el impreso. Reglas: columnas.ts.
   */
  columnas_apagadas: ColumnaOrdenable[];
  /**
   * Hasta qué hora («HH:MM») la entrega de las 07:00 es «a tiempo» (0219; de fábrica 09:00). Después
   * la guardia todavía entrega, como tardía, hasta las 07:00 siguientes (Ángel, 5 dic; 0592). Lo
   * lee la base con app.hora_corte_entrega.
   */
  entrega_hora_corte: string;
  /**
   * SIN USO desde 0580 (se conserva por compatibilidad): antes, horas desde el ingreso en que un
   * paciente con protocolo incompleto se veía «Recién ingresado» (0420). Ahora se ve siempre
   * «Completar protocolo» y «Recién ingresado» es la marca del corte de guardia (Ángel, 4 dic;
   * `esRecienIngresado`, dominio/corte-guardia.ts).
   */
  recien_ingresado_horas: number;
}

/**
 * Desde qué hora de pared («HH:MM», hora del servicio) se ve el acceso a la entrega de guardia del
 * relevo de las 07:00 (ronda de correcciones del 2 dic, punto 3): de esta hora a la hora de corte
 * (`entrega_hora_corte`). Fija: no tiene pantalla. Reglas: lib/dominio/entrega.ts.
 */
export const ENTREGA_HORA_INICIO = "05:00";

/** Modos de asignación del médico tratante (banderas.censo.tratante_modo, 0073). */
export type ModoTratante = "quien_ingresa" | "rol_al_ingresar" | "rol_al_asignar_cama";

export const CONFIG_CENSO_FABRICA: Readonly<ConfigCenso> = Object.freeze({
  hb_baja: 10,
  hb_transfusion: 8,
  tp_prolongado_seg: 15,
  plaquetas_bajas: 150_000,
  glucosa_no_operable: 190,
  glucosa_normal_min: 60,
  glucosa_normal_max: 125,
  edad_valoracion: 45,
  sangrado_sugiere_hb_ml: 100,
  estancia_prolongada_dias: 7,
  alerta_listo_alta_dias: 1,
  alerta_en_evolucion_dias: 3,
  cama_unica: true,
  actualizacion_diaria: "aviso",
  tsh_baja: 0.4,
  tsh_alta: 4.5,
  tsh_critica: 10,
  hb_control_cie10: [
    "S72",
    "M16",
    "S82.1",
    "S82.2",
    "S82.3",
    "S82.7",
    "S42.2",
    "S32.3",
    "S32.4",
    "S32.5",
    "S32.7",
  ],
  ambulancia_cie10: [
    "S72",
    "M16",
    "S73",
    "S42.2",
    "S42.3",
    "S42.4",
    "S52.2",
    "S52.3",
    "S52.4",
    "S82.1",
    "S82.2",
    "S82.3",
    "S82.7",
    "S32",
    "S33",
    "S12",
    "S13",
    "S22.0",
    "S22.1",
    "M41",
    "M43",
    "M48",
    "M50",
    "M51",
  ],
  tratante_modo: "quien_ingresa",
  anular_ingreso_min: 15,
  adjuntos_max_por_estancia: 150,
  adjuntos_mb_por_estancia: 60,
  unidades_destino: [],
  alerta_pendiente_horas: 72,
  fuera_alerta_horas: 8,
  espera_cama_alerta_horas: 8,
  vigencia_labs_dias: 30,
  orden_columnas: [...COLUMNAS_ORDENABLES],
  columnas_apagadas: [...COLUMNAS_APAGADAS_FABRICA],
  entrega_hora_corte: "09:00",
  recien_ingresado_horas: 12,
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
      if (mismoTipo(fabrica, valor))
        salida[clave] =
          clave === "unidades_destino"
            ? (valor as unknown[]).filter((x): x is string => typeof x === "string")
            : clave === "orden_columnas"
              ? normalizarOrden(valor)
              : clave === "columnas_apagadas"
                ? normalizarApagadas(valor)
                : valor;
    }
  }
  return salida as unknown as ConfigCenso;
}

/** Los límites de la glucosa en tres bandas (0711) desde la configuración del censo. */
export function limitesGlucosa(
  cfg: Pick<ConfigCenso, "glucosa_normal_min" | "glucosa_normal_max" | "glucosa_no_operable">,
): LimitesGlucosa {
  return {
    min: cfg.glucosa_normal_min,
    max: Math.min(cfg.glucosa_normal_max, cfg.glucosa_no_operable),
    noOperable: cfg.glucosa_no_operable,
  };
}
