/**
 * Reglas puras del censo (especificación §6, §7, §12, §16 y decisiones del 28-nov-2026).
 * Las que también decide la base (valoraciones requeridas, alertas de Hb posquirúrgica)
 * repiten exactamente la regla de 0041/0042.
 */
import { CONFIG_CENSO_FABRICA, type ConfigCenso } from "./config";
import type { ContextoLaboratorio, EstadoEstancia, EstudioLab, LabsVigentes } from "./tipos";

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
const ms = (iso: string | Date) => (typeof iso === "string" ? Date.parse(iso) : iso.getTime());

// ── Valoraciones (§7) ──────────────────────────────────────────────────────────
/** VPO y VPA: más de 45 años o alguna comorbilidad (igual que app.asegurar_pendientes_regla). */
export function requiereValoraciones(
  edad: number,
  comorbilidades: readonly string[],
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): boolean {
  return edad > cfg.edad_valoracion || comorbilidades.length > 0;
}

/** Enfermedad tiroidea sin TSH → pendiente "tomar TSH". */
export function requiereTsh(comorbilidades: readonly string[], tsh: number | null): boolean {
  return comorbilidades.includes("tiroides") && tsh === null;
}

// ── Alertas de laboratorio (§6) ────────────────────────────────────────────────
export type NivelAlerta = "rojo" | "urgente";

export interface AlertaLab {
  clave:
    | "hb_baja"
    | "hb_posquirurgica_baja"
    | "valorar_transfusion"
    | "tp_prolongado"
    | "plaquetas_bajas"
    | "glucosa_no_operable";
  estudio: EstudioLab;
  nivel: NivelAlerta;
  texto: string;
}

/**
 * Qué se pinta y qué se avisa con los laboratorios vigentes. Solo referencia; nunca bloquea.
 * - Hb < 10: rojo (posquirúrgica: rojo + un solo aviso breve, que manda la base).
 * - Hb posquirúrgica < 8: "valorar transfusión" (urgente).
 * - TP > 15 s, plaquetas < 150,000, glucosa > 200 (no operable): rojo.
 * - TSH: sin corte.
 */
export function alertasLaboratorio(
  labs: Partial<Record<EstudioLab, { valor: number; contexto?: ContextoLaboratorio } | null>>,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): AlertaLab[] {
  const alertas: AlertaLab[] = [];
  const hb = labs.hb;
  if (hb && hb.valor < cfg.hb_baja) {
    const posq = hb.contexto === "posquirurgico";
    alertas.push({
      clave: posq ? "hb_posquirurgica_baja" : "hb_baja",
      estudio: "hb",
      nivel: "rojo",
      texto: `${posq ? "Hb posquirúrgica" : "Hb"} menor de ${cfg.hb_baja} g/dL`,
    });
    if (posq && hb.valor < cfg.hb_transfusion) {
      alertas.push({
        clave: "valorar_transfusion",
        estudio: "hb",
        nivel: "urgente",
        texto: "Valorar transfusión",
      });
    }
  }
  if (labs.tp && labs.tp.valor > cfg.tp_prolongado_seg) {
    alertas.push({
      clave: "tp_prolongado",
      estudio: "tp",
      nivel: "rojo",
      texto: `TP mayor de ${cfg.tp_prolongado_seg} s`,
    });
  }
  if (labs.plaquetas && labs.plaquetas.valor < cfg.plaquetas_bajas) {
    alertas.push({
      clave: "plaquetas_bajas",
      estudio: "plaquetas",
      nivel: "rojo",
      texto: `Plaquetas menores de ${cfg.plaquetas_bajas.toLocaleString("en-US")}`,
    });
  }
  if (labs.glucosa && labs.glucosa.valor > cfg.glucosa_no_operable) {
    alertas.push({
      clave: "glucosa_no_operable",
      estudio: "glucosa",
      nivel: "rojo",
      texto: `Glucosa mayor de ${cfg.glucosa_no_operable}: no operable`,
    });
  }
  return alertas;
}

/** ¿Ese valor se pinta en rojo? */
export function labEnRojo(
  estudio: EstudioLab,
  valor: number,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): boolean {
  switch (estudio) {
    case "hb":
      return valor < cfg.hb_baja;
    case "tp":
      return valor > cfg.tp_prolongado_seg;
    case "plaquetas":
      return valor < cfg.plaquetas_bajas;
    case "glucosa":
      return valor > cfg.glucosa_no_operable;
    case "tsh":
      return false;
  }
}

/**
 * Aviso NO bloqueante al programar (decisión del 28-nov-2026): última Hb < 10.
 * null si no aplica (sin Hb no se avisa: el semáforo ya dice "falta hemoglobina").
 */
export function avisoHbAlProgramar(
  hbUltima: number | null,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): string | null {
  if (hbUltima === null || hbUltima >= cfg.hb_baja) return null;
  return `La última hemoglobina registrada es menor de ${cfg.hb_baja}. Actualice el dato; riesgo alto de suspensión.`;
}

/**
 * Sugerir Hb posquirúrgica: sangrado transquirúrgico > 100 ml y sin Hb tomada después de la
 * cirugía (la misma regla que devuelve app.fn_salida_operado como `sugerir_hb`).
 */
export function sugerirHbPosquirurgica(
  sangradoMl: number | null,
  finCirugia: string | null,
  labs: Pick<LabsVigentes, "hb">,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): boolean {
  if (sangradoMl === null || sangradoMl <= cfg.sangrado_sugiere_hb_ml) return false;
  const hb = labs.hb;
  if (!hb) return true;
  return finCirugia !== null && ms(hb.tomado_en) < ms(finCirugia);
}

// ── Reloj de meta (cadera) desde el ingreso a piso (§16) ───────────────────────
export interface Meta {
  nombre: string;
  horas_amarillo: number;
  horas_rojo: number;
}

export interface RelojMeta {
  nombre: string;
  horas: number;
  nivel: "verde" | "amarillo" | "rojo";
  /** El reloj se detiene al entrar a quirófano. */
  detenido: boolean;
}

/**
 * Horas desde el ingreso a piso hasta la entrada a quirófano (o hasta ahora). Amarillo a las
 * 24 h y rojo a las 48 h de fábrica (las horas vienen de metas_tiempo).
 */
export function relojMeta(
  meta: Meta | null,
  ingresoEn: string,
  ahora: Date,
  entradaQuirofano: string | null = null,
): RelojMeta | null {
  if (!meta) return null;
  const fin = entradaQuirofano ? ms(entradaQuirofano) : ahora.getTime();
  const horas = Math.max(0, (fin - ms(ingresoEn)) / HORA_MS);
  const nivel =
    horas >= Number(meta.horas_rojo)
      ? "rojo"
      : horas >= Number(meta.horas_amarillo)
        ? "amarillo"
        : "verde";
  return {
    nombre: meta.nombre,
    horas: Math.floor(horas * 10) / 10,
    nivel,
    detenido: entradaQuirofano !== null,
  };
}

// ── Estado efectivo y alertas de tiempo (§16) ──────────────────────────────────
/**
 * La tarea programada pasa las prealtas vencidas cada 15 min; mientras tanto, la vista ya
 * muestra "listo para alta" si se cumplieron las 24 h.
 */
export function estadoEfectivo(
  estado: EstadoEstancia,
  prealtaHasta: string | null,
  ahora: Date,
): EstadoEstancia {
  if (estado === "prealta" && prealtaHasta && ms(prealtaHasta) <= ahora.getTime()) {
    return "listo_para_alta";
  }
  return estado;
}

export type AlertaTiempo = "listo_para_alta_prolongado" | "en_evolucion_prolongado";

/** Parpadeo por demasiados días en "listo para alta" (> 1) o "en evolución" (> 3). */
export function alertaTiempoEnEstado(
  estado: EstadoEstancia,
  estadoDesde: string,
  ahora: Date,
  cfg: ConfigCenso = CONFIG_CENSO_FABRICA,
): AlertaTiempo | null {
  const dias = (ahora.getTime() - ms(estadoDesde)) / DIA_MS;
  if (estado === "listo_para_alta" && dias > cfg.alerta_listo_alta_dias) {
    return "listo_para_alta_prolongado";
  }
  if (estado === "en_evolucion" && dias > cfg.alerta_en_evolucion_dias) {
    return "en_evolucion_prolongado";
  }
  return null;
}

/** Estancia resaltada: más de 7 días naturales. */
export function estanciaProlongada(dias: number, cfg: ConfigCenso = CONFIG_CENSO_FABRICA): boolean {
  return dias > cfg.estancia_prolongada_dias;
}

/** Días-cama perdidos por alta demorada (días, con un decimal). */
export function diasCamaPerdidos(horasAltaDemorada: number | null): number {
  return horasAltaDemorada ? Math.round((horasAltaDemorada / 24) * 10) / 10 : 0;
}
