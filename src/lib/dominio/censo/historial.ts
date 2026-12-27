/**
 * Historial de pendientes en la ficha (docs/decisiones/2026-11-30-historial-de-pendientes.md).
 * Lo que devuelve app.historial_pendientes (0136) y cómo se agrupa para leerlo en estancias
 * largas (30–50+ días): por día de cierre, del más reciente al más antiguo. Puro y probado.
 */
import type { TipoPendiente } from "./tipos";
import type { Adjunto } from "./laboratorios";

/** Los renglones del protocolo prequirúrgico (los mismos de app.fn_requiere_protocolo). */
export const PENDIENTES_DE_PROTOCOLO: readonly TipoPendiente[] = [
  "labs_prequirurgicos",
  "labs_tomados",
  "tomar_tsh",
  "ecg",
  "rx_lesion",
  "rx_torax",
  "vpo",
  "vpa",
];

export const esDeProtocolo = (t: TipoPendiente) => PENDIENTES_DE_PROTOCOLO.includes(t);

export interface RenglonHistorial {
  id: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  estado: "abierto" | "resuelto" | "cancelado";
  origen: string;
  cierre_decision: "hecho" | "no_aplica" | "consulta_externa" | "anulado" | null;
  /** Comentario del cierre; en un anulado, el motivo. */
  cierre_nota: string | null;
  creado_en: string;
  /** Nacimiento (0141): lo que mide la antigüedad y "cuánto tardó". */
  nacio_en?: string;
  nacio_de?: string | null;
  proceso_desde?: string;
  /** Quién lo pidió (0142). */
  creado_por?: { id: string; nombre: string | null } | null;
  cerrado_en: string | null;
  cerrado_por: { id: string; nombre: string | null } | null;
  /** La última vez que se deshizo (1386): quién y cuándo. Lo demás es de quien lo pidió. */
  deshecho?: { por: { id: string; nombre: string | null } | null; en: string } | null;
  /**
   * Este cierre ya no vale: se hizo y se deshizo (1386). Solo llega en el historial del internamiento, sin su nota,
   * su resultado ni sus fotos. No es un «Hecho»: no se deshace ni se le agrega nada.
   */
  se_deshizo?: { por: { id: string; nombre: string | null } | null; en: string } | null;
  /** Las veces que se imprimió y se dijo que la hoja no salió (1443): con su folio, quién y cuándo. */
  regresadas?: {
    folio: number | null;
    por: { id: string; nombre: string | null } | null;
    en: string;
  }[];
  fotos: Adjunto[];
  /**
   * Renglón de laboratorios del protocolo hecho, pero los laboratorios requeridos ya vencieron
   * (0155): no cuenta como cumplido. Lo calcula la lectura (app.historial_pendientes).
   */
  vencido?: boolean;
  /**
   * Lo que se registró al cerrarlo (0630, t1): laboratorios, valoración, solicitud… Crudo de la base;
   * se lee con `leerResultado` / `resumenResultado` (resultado.ts).
   */
  resultado?: unknown;
  /** Solo los estudios de imagen (1314): «resultado» es el de la cirugía; «control», uno pedido después. */
  momento?: "lesion" | "resultado" | "control" | null;
}

export interface HistorialPendientes {
  protocolo: RenglonHistorial[];
  otros: RenglonHistorial[];
  /** Solo para el jefe (0142): los anulados, con motivo y quién. Vacío para los demás. */
  anulados?: RenglonHistorial[];
  /** Desde cuándo cuenta «Desde el último pase» (0630, `app.ultimo_pase_de`); crudo. */
  ultimo_pase?: unknown;
}

/** Nacimiento de un renglón: `nacio_en` (0141) o, en datos anteriores, `creado_en`. */
export const nacimiento = (r: { nacio_en?: string | null; creado_en: string }) =>
  r.nacio_en ?? r.creado_en;

const ZONA = "America/Merida";

/** Día (AAAA-MM-DD) en Mérida de un instante. */
export function diaMerida(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: ZONA });
}

/**
 * Agrupa los renglones cerrados por día de cierre (Mérida), del día más reciente al más
 * antiguo y, dentro de cada día, del cierre más reciente al más antiguo. Los que no tienen
 * fecha de cierre no entran.
 */
export function agruparPorDia(
  renglones: readonly RenglonHistorial[],
): { dia: string; renglones: RenglonHistorial[] }[] {
  const grupos = new Map<string, RenglonHistorial[]>();
  const ordenados = renglones
    .filter((r) => r.cerrado_en)
    .sort((a, b) => Date.parse(b.cerrado_en!) - Date.parse(a.cerrado_en!));
  for (const r of ordenados) {
    const d = diaMerida(r.cerrado_en!);
    const g = grupos.get(d);
    if (g) g.push(r);
    else grupos.set(d, [r]);
  }
  return [...grupos.entries()].map(([dia, rs]) => ({ dia, renglones: rs }));
}

/** "Hecho 30 nov · Dr. Pérez" / "No aplica 30 nov" / "Pendiente". */
export function estadoRenglon(
  r: Pick<RenglonHistorial, "estado" | "cierre_decision">,
): "pendiente" | "hecho" | "no_aplica" | "consulta_externa" | "anulado" {
  if (r.estado === "abierto") return "pendiente";
  if (r.cierre_decision === "anulado") return "anulado";
  if (r.estado === "cancelado" || r.cierre_decision === "no_aplica") return "no_aplica";
  if (r.cierre_decision === "consulta_externa") return "consulta_externa";
  return "hecho";
}
