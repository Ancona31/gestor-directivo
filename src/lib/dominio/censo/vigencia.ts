/**
 * Vigencia de los laboratorios prequirúrgicos (respuesta de Ángel del 30 nov: 30 días desde la
 * fecha de toma). Espejo de la regla ÚNICA de la base (0155): `app.lab_dias_restantes` y
 * `app.vigencia_labs`. Quien decide es la base; aquí se formatea y se prueba lo mismo
 * (vigencia.test.ts usa los mismos casos que supabase/tests/155_vigencia_laboratorios.sql).
 *
 *   restantes = (día de la toma en Mérida + días) − día de hoy en Mérida
 *   ≥ 0 vigente ("vence hoy" con 0) · < 0 vencido
 *
 * La hora no cuenta: el día de calendario de Mérida es el que manda (un "Hoy" sin hora guarda la
 * hora de captura). Solo cuentan los VALORES de los laboratorios requeridos (Hb, TP y plaquetas
 * siempre; glucosa del diabético; TSH del tiroideo): una foto de la hoja no es un valor.
 */
import { ahoraDelServidor } from "../reloj";
import type { EstudioLab } from "./tipos";

/** Plazo de fábrica (banderas.censo.vigencia_labs_dias). */
export const VIGENCIA_LABS_FABRICA = 30;
/** Por vencer: desde aquí el texto va en el tono de atención. */
export const DIAS_POR_VENCER = 3;

const ZONA = "America/Merida";
const DIA = 86_400_000;

/** Día de calendario de Mérida (AAAA-MM-DD) de un instante. */
function diaMerida(x: string | Date): string {
  const d = typeof x === "string" ? new Date(x) : x;
  return d.toLocaleDateString("en-CA", { timeZone: ZONA });
}
const aDias = (dia: string) => Math.round(Date.parse(`${dia}T00:00:00Z`) / DIA);

/** Igual que app.lab_dias_restantes: un plazo inválido usa el de fábrica; nunca menos de 1. */
export function diasRestantesLab(
  tomadoEn: string | Date,
  dias: number | null | undefined,
  ahora: string | Date = ahoraDelServidor(),
): number {
  const plazo = Number.isFinite(dias)
    ? Math.max(1, Math.trunc(dias as number))
    : VIGENCIA_LABS_FABRICA;
  return aDias(diaMerida(tomadoEn)) + plazo - aDias(diaMerida(ahora));
}

/** Requeridos para el protocolo, en el orden de la base. */
export function labsRequeridos(comorbilidades: readonly string[]): EstudioLab[] {
  return [
    "hb",
    "tp",
    "plaquetas",
    ...(comorbilidades.includes("diabetes") ? (["glucosa"] as const) : []),
    ...(comorbilidades.includes("tiroides") ? (["tsh"] as const) : []),
  ];
}

/** Lo que trae la fila del censo (app.vigencia_labs). */
export interface VigenciaLabs {
  /** El paciente está en su protocolo prequirúrgico (la vigencia importa). */
  aplica: boolean;
  dias: number;
  labs: Partial<
    Record<
      EstudioLab,
      { tomado_en: string; laboratorio_id: string; vence_el: string; restantes: number }
    >
  >;
  vence_el: string | null;
  /** Los días que le quedan a la toma más próxima a vencer. */
  restantes: number | null;
  vencidos: EstudioLab[];
}

/** Igual que app.vigencia_labs, a partir de los valores vigentes (para avisar antes de guardar). */
export function vigenciaDeLabs(
  labs: Partial<Record<EstudioLab, { tomado_en: string } | null>>,
  comorbilidades: readonly string[],
  dias: number = VIGENCIA_LABS_FABRICA,
  ahora: string | Date = ahoraDelServidor(),
): { restantes: number | null; vencidos: EstudioLab[] } {
  let restantes: number | null = null;
  const vencidos: EstudioLab[] = [];
  for (const k of labsRequeridos(comorbilidades)) {
    const m = labs[k];
    if (!m?.tomado_en) continue;
    const r = diasRestantesLab(m.tomado_en, dias, ahora);
    restantes = restantes === null ? r : Math.min(restantes, r);
    if (r < 0) vencidos.push(k);
  }
  return { restantes, vencidos };
}

const NOMBRE_CORTO: Record<EstudioLab, string> = {
  hb: "Hb",
  tp: "TP",
  plaquetas: "plaquetas",
  glucosa: "glucosa",
  tsh: "TSH",
};

/** Igual que app.texto_labs_vencidos (motivo del semáforo y de "Programar"). */
export function textoLabsVencidos(vencidos: readonly EstudioLab[], dias: number): string {
  return `Laboratorios vencidos: ${vencidos.map((k) => NOMBRE_CORTO[k]).join(", ")} (más de ${dias} días)`;
}

/** "Vence en 5 días" · "Vence mañana" · "Vence hoy" · "Vencidos". */
export function textoVigencia(restantes: number): string {
  if (restantes < 0) return "Vencidos";
  if (restantes === 0) return "Vence hoy";
  if (restantes === 1) return "Vence mañana";
  return `Vence en ${restantes} días`;
}

/** Vencidos o por vencer (≤ 3 días): el texto va en el tono de atención. Sin alarmas. */
export function vigenciaEnAtencion(restantes: number | null | undefined): boolean {
  return typeof restantes === "number" && restantes <= DIAS_POR_VENCER;
}

/**
 * Lo que se dice junto a una toma (ficha y "Estudios y labs"): solo si la vigencia aplica y la
 * toma tiene el valor vigente de algún laboratorio requerido. null si no aplica.
 */
export function vigenciaDeToma(
  v: VigenciaLabs | null | undefined,
  laboratorioIds: readonly string[],
): { restantes: number; texto: string; atencion: boolean } | null {
  if (!v?.aplica) return null;
  let restantes: number | null = null;
  for (const m of Object.values(v.labs)) {
    if (m && laboratorioIds.includes(m.laboratorio_id)) {
      restantes = restantes === null ? m.restantes : Math.min(restantes, m.restantes);
    }
  }
  if (restantes === null) return null;
  return { restantes, texto: textoVigencia(restantes), atencion: vigenciaEnAtencion(restantes) };
}
