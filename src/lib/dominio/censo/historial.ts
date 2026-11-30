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
  cierre_decision: "hecho" | "no_aplica" | "consulta_externa" | null;
  cierre_nota: string | null;
  creado_en: string;
  cerrado_en: string | null;
  cerrado_por: { id: string; nombre: string | null } | null;
  fotos: Adjunto[];
}

export interface HistorialPendientes {
  protocolo: RenglonHistorial[];
  otros: RenglonHistorial[];
}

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
): "pendiente" | "hecho" | "no_aplica" | "consulta_externa" {
  if (r.estado === "abierto") return "pendiente";
  if (r.estado === "cancelado" || r.cierre_decision === "no_aplica") return "no_aplica";
  if (r.cierre_decision === "consulta_externa") return "consulta_externa";
  return "hecho";
}
