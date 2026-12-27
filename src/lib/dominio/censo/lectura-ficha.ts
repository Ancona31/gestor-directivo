/**
 * La ficha del paciente en UNA lectura (`GET /api/censo/ficha`): qué partes tiene y cómo viajan. El
 * servidor las lee a la par y manda una línea de JSON por parte en cuanto está lista; ninguna espera a
 * otra y la que falla lo dice en su línea. Cada línea lleva el internamiento, y quien la recibe
 * descarta la que no sea del paciente que está a la vista.
 */
import type { EvolucionDeFotos } from "@/lib/dominio/evolucion-fotos";
import type { ResumenSerie } from "@/lib/dominio/pendientes-recurrentes";
import type { BateriaLeida } from "./bateria";
import type { HistorialPendientes } from "./historial";
import type { LabEnTexto } from "./textos-de-laboratorio";
import type { Miniaturas } from "./miniaturas";
import type { Adjunto, FotosDePendiente, SugerenciaLaboratorio } from "./laboratorios";

export interface DatosDeFicha {
  historial: HistorialPendientes;
  evolucion: EvolucionDeFotos;
  /** Los pendientes con foto (`app.fotos_de_pendientes`): de aquí salen las placas. */
  fotos: FotosDePendiente[];
  laboratorios: {
    baterias: BateriaLeida[];
    sugerencias: SugerenciaLaboratorio[];
    /** Lo cerrado como texto que nadie ha pasado a laboratorios (pedido 98). */
    textos: LabEnTexto[];
  };
  adjuntos: Adjunto[];
  series: ResumenSerie[];
}

export type ParteDeFicha = keyof DatosDeFicha;

export const PARTES_DE_FICHA: readonly ParteDeFicha[] = [
  "historial",
  "evolucion",
  "fotos",
  "laboratorios",
  "adjuntos",
  "series",
];

/** Lo que acompaña a una parte para no volver a pedirlo, por archivo. */
export interface ImagenesDeLinea {
  /** Direcciones firmadas (60 s) de las placas que la ficha abre sola. */
  direcciones?: Record<string, { url: string; mime: string }>;
  /** Miniaturas de las fotos de esta parte (null: no tiene). */
  miniaturas?: Miniaturas;
}

/**
 * `huella`: la del en vivo leída ANTES que la parte. Si es la de ahora, la parte está al día; una
 * lectura a la que le faltó algo nunca la trae igual.
 */
export type LineaDeFicha = {
  [K in ParteDeFicha]: { estancia: string; parte: K } & (
    | ({ ok: true; valor: DatosDeFicha[K]; huella: string | null } & ImagenesDeLinea)
    | { ok: false; error: string }
  );
}[ParteDeFicha];

/** «historial,fotos» → partes; todas si no viene; null si alguna no existe. */
export function partesDeLista(texto: string | null): ParteDeFicha[] | null {
  if (texto === null) return [...PARTES_DE_FICHA];
  const pedidas = [...new Set(texto.split(","))];
  const conocidas = PARTES_DE_FICHA.filter((p) => pedidas.includes(p));
  return conocidas.length === pedidas.length ? conocidas : null;
}
