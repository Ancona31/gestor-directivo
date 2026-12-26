/**
 * Pendientes recurrentes (Ángel, 5 dic; 0599; docs/especificacion/origen/pendientes-recurrentes.md).
 *
 * «Son pendientes que se asignan y que se tienen que estar actualizando cada cierto tiempo, ej.
 * curación de la herida con fotos diarias […] En caso de que el pendiente no se complete en el
 * intervalo especificado, se marcará que no se realizó el pasado y deberá renovarse el nuevo periodo.»
 *
 * Una serie se repite cada periodo; cada vuelta es un pendiente normal con la marca
 * «se repite · diario». Los periodos (gemela de app.periodo_de_serie, mismos casos en
 * `pendientes-recurrentes.test.ts` y en supabase/tests/599_pendientes_recurrentes.sql):
 *  · diario: el día de guardia, 07:00 a 07:00 en la zona de la unidad;
 *  · cada_12h: 07–19 y 19–07; cada_turno: 07–14, 14–21 y 21–07 (turnos del piso);
 *  · cada_2_dias, cada_3_dias, semanal: bloques de días de guardia desde el día de inicio (ancla).
 *
 * Omisiones: se muestran el total y las seguidas («3 omisiones, 2 seguidas»): el total dice cuántos
 * ciclos se han omitido (lo que pidió Ángel), las seguidas si se está corrigiendo.
 */
import type { Adjunto } from "./censo";
import { diaDeGuardiaEn, instanteDePared } from "./corte-guardia";

export const FRECUENCIAS = [
  "cada_turno",
  "cada_12h",
  "diario",
  "cada_2_dias",
  "cada_3_dias",
  "semanal",
] as const;
export type FrecuenciaSerie = (typeof FRECUENCIAS)[number];

export const FRECUENCIA_POR_OMISION: FrecuenciaSerie = "diario";

/** Lo que dice la marca y el selector (corto, de un toque). */
export const ETIQUETA_FRECUENCIA: Record<FrecuenciaSerie, string> = {
  cada_turno: "Cada turno",
  cada_12h: "Cada 12 h",
  diario: "Diario",
  cada_2_dias: "Cada 2 días",
  cada_3_dias: "Cada 3 días",
  semanal: "Semanal",
};

/** El periodo anterior, como se dice: «no se hizo ayer», «no se hizo el turno pasado». */
const PERIODO_PASADO: Record<FrecuenciaSerie, string> = {
  cada_turno: "el turno pasado",
  cada_12h: "las 12 h pasadas",
  diario: "ayer",
  cada_2_dias: "en los 2 días pasados",
  cada_3_dias: "en los 3 días pasados",
  semanal: "la semana pasada",
};

/** Tipos que se pueden repetir (gemela de app.tipos_que_se_repiten). Nada de quirófano. */
export const TIPOS_QUE_SE_REPITEN = [
  "curacion",
  "otro",
  "transfundir",
  "actualizar_labs",
  "hb_posquirurgica",
  "rx_control",
  "lab_especial",
  "interconsulta",
  "otra_unidad",
  "donadores",
] as const;

export function seRepiteTipo(tipo: string): boolean {
  return (TIPOS_QUE_SE_REPITEN as readonly string[]).includes(tipo);
}
/**
 * ¿Puede pedirse «Con foto»? Todos los de la lista menos el material (Ángel, 25 dic): ese se cumple
 * eligiéndolo en su panel. Gemela de app.pendiente_datos_pedido (1395).
 */
export function puedeExigirFoto(tipo: string): boolean {
  return tipo !== "material_osteosintesis";
}

export type HastaSerie = "alta" | "veces" | "fecha";

export interface Periodo {
  desde: Date;
  hasta: Date;
}

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
function diasEntre(desde: string, hasta: string): number {
  return Math.round(
    (Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000,
  );
}

const DIAS_DEL_BLOQUE: Partial<Record<FrecuenciaSerie, number>> = {
  diario: 1,
  cada_2_dias: 2,
  cada_3_dias: 3,
  semanal: 7,
};

/**
 * El periodo de una serie que contiene al instante (zona de la unidad del servicio). `ancla` es el
 * día de guardia (AAAA-MM-DD) desde el que cuentan los bloques de varios días.
 */
export function periodoDeSerie(
  frecuencia: FrecuenciaSerie,
  ancla: string | null,
  instante: string | Date,
  zona?: string | null,
): Periodo {
  const dia = diaDeGuardiaEn(instante, zona);
  const siguiente = sumarDias(dia, 1);
  const en = (fecha: string, hhmm: string) => instanteDePared(fecha, hhmm, zona);
  const t = (typeof instante === "string" ? new Date(instante) : instante).getTime();
  if (frecuencia === "cada_turno") {
    if (t < en(dia, "14:00").getTime()) return { desde: en(dia, "07:00"), hasta: en(dia, "14:00") };
    if (t < en(dia, "21:00").getTime()) return { desde: en(dia, "14:00"), hasta: en(dia, "21:00") };
    return { desde: en(dia, "21:00"), hasta: en(siguiente, "07:00") };
  }
  if (frecuencia === "cada_12h") {
    if (t < en(dia, "19:00").getTime()) return { desde: en(dia, "07:00"), hasta: en(dia, "19:00") };
    return { desde: en(dia, "19:00"), hasta: en(siguiente, "07:00") };
  }
  const n = DIAS_DEL_BLOQUE[frecuencia] ?? 1;
  const base = ancla ?? dia;
  const k = Math.floor(diasEntre(base, dia) / n) * n;
  return { desde: en(sumarDias(base, k), "07:00"), hasta: en(sumarDias(base, k + n), "07:00") };
}

// ── Lo que devuelve la base (app.serie_resumen, app.series_de_estancia) ───────────

export type ResultadoVuelta = "hecha" | "no_realizada" | "cancelada" | "terminada";
export type MotivoVuelta =
  | "quirofano"
  | "fuera_de_la_unidad"
  | "sin_cama"
  | "en_pausa"
  | "egreso"
  | "manual"
  | "veces"
  | "fecha";

export interface PersonaBreve {
  id: string;
  nombre: string;
  tipo?: string;
}

export interface VueltaDeSerie {
  numero: number;
  desde: string;
  hasta: string;
  resultado: ResultadoVuelta | null;
  motivo: MotivoVuelta | null;
  cerrada_en: string | null;
  pendiente_id: string | null;
  por: PersonaBreve | null;
  nota: string | null;
  /** Las fotos de la vuelta (como los demás adjuntos), en orden. */
  fotos: Adjunto[];
}

export interface CambioDeSerie {
  accion: "crear" | "pausar" | "reanudar" | "frecuencia" | "terminar";
  antes: { estado?: string; frecuencia?: FrecuenciaSerie } | null;
  despues: { estado?: string; frecuencia?: FrecuenciaSerie; motivo?: string } | null;
  en: string;
  por: PersonaBreve | null;
}

export interface ResumenSerie {
  id: string;
  estancia_id: string;
  tipo: string;
  descripcion: string | null;
  datos: Record<string, unknown>;
  nombre: string;
  frecuencia: FrecuenciaSerie;
  estado: "activa" | "pausada" | "terminada";
  exige_foto: boolean;
  hasta: HastaSerie;
  veces: number | null;
  hasta_fecha: string | null;
  terminada_en: string | null;
  terminada_motivo: "manual" | "egreso" | "veces" | "fecha" | null;
  asignada_a: PersonaBreve | null;
  creada_por: PersonaBreve | null;
  creada_en: string;
  vigente: { pendiente_id: string | null; numero: number; desde: string; hasta: string } | null;
  vueltas: number;
  hechas: number;
  omisiones: number;
  racha: number;
  ultima_omision: {
    numero: number;
    desde: string;
    hasta: string;
    motivo: MotivoVuelta | null;
  } | null;
  /** Solo en series_del_piso. */
  cama?: string | null;
  paciente?: string | null;
  /** Solo en series_de_estancia. */
  tira?: VueltaDeSerie[];
  cambios?: CambioDeSerie[];
}

/** La marca que lleva el pendiente de una vuelta en `datos.serie`. */
export interface MarcaDeSerie {
  id: string;
  frecuencia: FrecuenciaSerie;
  numero?: number;
  exige_foto?: boolean;
  hasta?: string;
  estado?: string;
}

export function marcaDeSerie(datos: unknown): MarcaDeSerie | null {
  if (!datos || typeof datos !== "object") return null;
  const s = (datos as { serie?: unknown }).serie;
  if (!s || typeof s !== "object") return null;
  const m = s as Partial<MarcaDeSerie>;
  if (typeof m.id !== "string" || !FRECUENCIAS.includes(m.frecuencia as FrecuenciaSerie))
    return null;
  return m as MarcaDeSerie;
}

/** ¿No queda hecho sin su foto? Lo pedido «Con foto» y la vuelta de una serie que la pide. */
export function pideFoto(datos: unknown): boolean {
  return (
    Boolean(marcaDeSerie(datos)?.exige_foto) ||
    (typeof datos === "object" &&
      datos !== null &&
      (datos as { exige_foto?: unknown }).exige_foto === true)
  );
}

/** «se repite · diario» (minúsculas: va en la línea de detalle del pendiente). */
export function textoSeRepite(frecuencia: FrecuenciaSerie): string {
  return `se repite · ${ETIQUETA_FRECUENCIA[frecuencia].toLowerCase()}`;
}

const MOTIVO_OMISION: Partial<Record<MotivoVuelta, string>> = {
  quirofano: "estaba en quirófano",
  fuera_de_la_unidad: "estaba fuera de la unidad",
  sin_cama: "estaba en espera de cama",
};

export function textoMotivo(motivo: MotivoVuelta | null | undefined): string | null {
  return (motivo && MOTIVO_OMISION[motivo]) ?? null;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * La marca discreta de omisiones de la ficha y del pase: «no se hizo ayer · 3 omisiones» (la
 * última vuelta cerrada no se hizo) o «3 omisiones» (ya se retomó). Nula si nunca se omitió.
 */
export function marcaDeOmisiones(
  s: Pick<ResumenSerie, "frecuencia" | "omisiones" | "racha">,
): string | null {
  if (!s.omisiones) return null;
  const total = plural(s.omisiones, "omisión", "omisiones");
  if (s.racha <= 0) return total;
  const cuando = `no se hizo ${PERIODO_PASADO[s.frecuencia]}`;
  const seguidas = s.racha > 1 && s.racha < s.omisiones ? ` (${s.racha} seguidas)` : "";
  return `${cuando} · ${total}${seguidas}`;
}

/** «Hasta el alta», «3 veces», «hasta el 12 dic». */
export function textoHasta(s: Pick<ResumenSerie, "hasta" | "veces" | "hasta_fecha">): string {
  if (s.hasta === "veces" && s.veces) return plural(s.veces, "vez", "veces");
  if (s.hasta === "fecha" && s.hasta_fecha) {
    const d = new Date(`${s.hasta_fecha}T12:00:00Z`);
    const f = d
      .toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" })
      .replace(".", "");
    return `hasta el ${f}`;
  }
  return "hasta el alta";
}

export const TEXTO_RESULTADO: Record<ResultadoVuelta, string> = {
  hecha: "Hecha",
  no_realizada: "No realizada",
  cancelada: "Cancelada",
  terminada: "Terminó",
};

/** Las opciones para pedirla, como las arma el formulario. */
export interface OpcionesSerie {
  frecuencia: FrecuenciaSerie;
  hasta: HastaSerie;
  veces?: number | null;
  hastaFecha?: string | null;
  exigeFoto: boolean;
}

export const OPCIONES_SERIE_INICIALES: OpcionesSerie = {
  frecuencia: FRECUENCIA_POR_OMISION,
  hasta: "alta",
  veces: null,
  hastaFecha: null,
  exigeFoto: false,
};

/** Lo que falta para poder pedirla (nulo: está completa). */
export function faltaEnOpciones(o: OpcionesSerie): string | null {
  if (o.hasta === "veces" && !(o.veces && o.veces >= 1 && o.veces <= 60))
    return "Cuántas veces: de 1 a 60";
  if (o.hasta === "fecha" && !o.hastaFecha) return "Elige la fecha fin";
  return null;
}
