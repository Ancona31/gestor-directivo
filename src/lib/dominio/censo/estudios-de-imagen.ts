/**
 * Fotos del estudio de imagen con su vista (1129): la radiografía AP y la lateral, y los cortes
 * representativos de TAC o resonancia. Se toman al ingresar («Fotos del estudio de la lesión») y al
 * cerrar la cirugía («Resultado posquirúrgico · AP y lateral»); quedan ligadas a su pendiente
 * (rx_lesion o rx_control) y la tarjeta del paciente las lee para el antes y el después.
 *
 * Qué es cada foto (`momento`, lo dice app.adjunto_json):
 *  - 'lesion': del pendiente «Radiografía de la lesión» (rx_lesion), el antes.
 *  - 'resultado': del «Estudio de imagen» que nació al operar (con `cirugia_id`) o del resultado
 *    que se trae al ingreso posquirúrgico; el después.
 *  - 'control': de cualquier otro «Estudio de imagen» (rx_control) pedido después.
 * Las fotos de antes de 1129 no tienen vista (null) y su momento se deduce del pendiente.
 */
import type { Adjunto, ModalidadEstudio } from "./laboratorios";

export type VistaEstudio = "ap" | "lateral" | "corte";
export type MomentoEstudio = "lesion" | "resultado" | "control";
/** El tipo de estudio que se elige con un toque; la radiografía es la de omisión. */
export type TipoEstudioImagen = "rx" | "tac" | "rm";

export const TIPOS_ESTUDIO_IMAGEN: readonly { clave: TipoEstudioImagen; titulo: string }[] = [
  { clave: "rx", titulo: "Radiografía" },
  { clave: "tac", titulo: "TAC" },
  { clave: "rm", titulo: "Resonancia" },
];

export const ETIQUETA_VISTA: Readonly<Record<VistaEstudio, string>> = {
  ap: "AP",
  lateral: "Lateral",
  corte: "Corte",
};

/** La vista que corresponde a cada tipo: AP y lateral, de radiografía; el corte, de TAC o RM. */
export const vistaValida = (vista: VistaEstudio, modalidad: ModalidadEstudio | null) =>
  vista === "corte" ? modalidad === "tac" || modalidad === "rm" : modalidad === "rx";

/** Una foto de estudio de imagen, como la lee la tarjeta. */
export interface FotoDeEstudio {
  adjunto: Adjunto;
  /** null en las fotos de antes de 1129. */
  vista: VistaEstudio | null;
  momento: MomentoEstudio;
  modalidad: ModalidadEstudio | null;
  /** Resultado posquirúrgico de una cirugía registrada. */
  cirugiaId: string | null;
}

/** El momento de una foto: lo que dice la base o, en las de antes, el tipo de su pendiente. */
export function momentoDeFoto(a: Adjunto): MomentoEstudio | null {
  if (a.tipo !== "estudio") return null;
  if (a.momento) return a.momento;
  if (a.pendiente_tipo === "rx_lesion") return "lesion";
  if (a.pendiente_tipo === "rx_control") return a.cirugia_id ? "resultado" : "control";
  return null;
}

const ORDEN_VISTA: Record<VistaEstudio | "nula", number> = { ap: 0, lateral: 1, corte: 2, nula: 3 };

/**
 * Las fotos de estudio de imagen de un pendiente (o de una lista de adjuntos): solo estudios
 * vigentes (sin anular) de la lesión, del resultado o de control, con su vista y su momento. Orden:
 * la más reciente primero por momento, y dentro de una misma toma AP, lateral y cortes.
 */
export function fotosDeEstudio(adjuntos: readonly Adjunto[]): FotoDeEstudio[] {
  const fotos: FotoDeEstudio[] = [];
  for (const a of adjuntos) {
    if (a.tipo !== "estudio" || a.anulado_en) continue;
    const momento = momentoDeFoto(a);
    if (!momento) continue;
    fotos.push({
      adjunto: a,
      vista: a.vista ?? null,
      momento,
      modalidad: a.modalidad,
      cirugiaId: a.cirugia_id ?? null,
    });
  }
  return fotos.sort(
    (x, y) =>
      ORDEN_VISTA[x.vista ?? "nula"] - ORDEN_VISTA[y.vista ?? "nula"] ||
      y.adjunto.creado_en.localeCompare(x.adjunto.creado_en),
  );
}

/** La más reciente de cada vista de un momento (la que se muestra en el antes y el después). */
export function ultimaPorVista(
  fotos: readonly FotoDeEstudio[],
  momento: MomentoEstudio,
): Partial<Record<VistaEstudio, FotoDeEstudio>> {
  const r: Partial<Record<VistaEstudio, FotoDeEstudio>> = {};
  for (const f of fotos) {
    if (f.momento !== momento || !f.vista || f.vista === "corte") continue;
    const ya = r[f.vista];
    if (!ya || f.adjunto.creado_en > ya.adjunto.creado_en) r[f.vista] = f;
  }
  return r;
}

/** Lo que hay, en palabras (igual que la nota de cierre de la base): «Rx AP y lateral · TAC, 2 cortes». */
export function resumenDeVistas(
  fotos: readonly { vista: VistaEstudio | null; modalidad: ModalidadEstudio | null }[],
): string {
  const ap = fotos.some((f) => f.vista === "ap");
  const lat = fotos.some((f) => f.vista === "lateral");
  const cortes = (m: ModalidadEstudio) =>
    fotos.filter((f) => f.vista === "corte" && f.modalidad === m).length;
  const partes: string[] = [];
  if (ap && lat) partes.push("Rx AP y lateral");
  else if (ap) partes.push("Rx AP");
  else if (lat) partes.push("Rx lateral");
  const tac = cortes("tac");
  const rm = cortes("rm");
  if (tac) partes.push(`TAC, ${tac} ${tac === 1 ? "corte" : "cortes"}`);
  if (rm) partes.push(`Resonancia, ${rm} ${rm === 1 ? "corte" : "cortes"}`);
  return partes.join(" · ");
}

// ── Cómo queda el estudio (ingreso y cierre) ──────────────────────────────────────

/**
 * Lo que se decide del estudio de imagen al ingresar o al cerrar la cirugía:
 *  - 'fotos': se cierra el pendiente con las fotos (una proyección basta; la otra se agrega
 *    después sin que quede pendiente).
 *  - 'sin_estudio': excepcional; el pendiente queda abierto, ligado al ingreso, con su motivo.
 *  - 'no_aplica': la lesión no requiere estudio de imagen (p. ej. tendinosa); no queda pendiente.
 *  - 'en_espera': el resultado posquirúrgico aún no sale; queda abierto en Piso.
 */
export type DecisionEstudio = "fotos" | "sin_estudio" | "no_aplica" | "en_espera";

export type MotivoSinEstudio = "urgencia" | "tomando" | "otro";

/** Motivos de «Sin estudio» (propuesta de la maqueta aprobada; «Otro» se escribe en una línea). */
export const MOTIVOS_SIN_ESTUDIO: readonly {
  clave: MotivoSinEstudio;
  titulo: string;
  detalle: string;
}[] = [
  { clave: "urgencia", titulo: "Urgencia: no hubo tiempo", detalle: "Situación de vida o muerte" },
  { clave: "tomando", titulo: "El estudio se está tomando", detalle: "Se sube en cuanto salga" },
  { clave: "otro", titulo: "Otro motivo", detalle: "Se escribe en una línea" },
];

export const MAX_MOTIVO_SIN_ESTUDIO = 80;

/** El motivo «Otro», como lo guarda la base: sin espacios de más, de 3 a 80 letras. */
export function motivoOtroValido(texto: string | null | undefined): boolean {
  const t = (texto ?? "").trim().replace(/\s+/g, " ");
  return t.length >= 3 && t.length <= MAX_MOTIVO_SIN_ESTUDIO && !/[\u0000-\u001f\u007f]/.test(t);
}

export function textoMotivoSinEstudio(motivo: MotivoSinEstudio, texto?: string | null): string {
  if (motivo === "otro") return (texto ?? "").trim().replace(/\s+/g, " ") || "Otro motivo";
  return MOTIVOS_SIN_ESTUDIO.find((m) => m.clave === motivo)!.titulo;
}

/** Lo que se lleva del estudio en el embudo (sin las fotos: esas viven solo en la pantalla). */
export interface EstudioCapturado {
  decision: DecisionEstudio;
  /** Con 'fotos': qué vistas hay (para el resumen y la línea de avance). */
  vistas?: readonly { vista: VistaEstudio; modalidad: TipoEstudioImagen }[];
  motivo?: MotivoSinEstudio;
  texto?: string;
}

/** ¿El estudio está contestado? Con fotos, al menos una; sin estudio, con su motivo. */
export function estudioContestado(e: EstudioCapturado | null | undefined): boolean {
  if (!e) return false;
  if (e.decision === "fotos") return (e.vistas?.length ?? 0) > 0;
  if (e.decision === "sin_estudio")
    return !!e.motivo && (e.motivo !== "otro" || motivoOtroValido(e.texto));
  return true;
}

/** La línea del estudio en el avance y el resumen. */
export function lineaDeEstudio(e: EstudioCapturado | null | undefined): string {
  if (!e) return "Sin contestar";
  switch (e.decision) {
    case "fotos":
      return resumenDeVistas(e.vistas ?? []) || "Sin fotos";
    case "no_aplica":
      return "No aplica";
    case "en_espera":
      return "En espera del resultado";
    case "sin_estudio":
      return `Sin estudio · ${e.motivo ? textoMotivoSinEstudio(e.motivo, e.texto) : "sin motivo"} · queda pendiente subirlo`;
  }
}

/** Los estudios de imagen que se registran en el ingreso (estancias.estudios_imagen). */
export function estudiosImagenDe(e: EstudioCapturado | null | undefined): string[] {
  if (!e || e.decision !== "fotos") return [];
  const r: string[] = [];
  const v = e.vistas ?? [];
  if (v.some((x) => x.modalidad === "rx")) r.push("radiografia");
  if (v.some((x) => x.modalidad === "tac")) r.push("tac");
  if (v.some((x) => x.modalidad === "rm")) r.push("rm");
  return r;
}

/** Lo que se elige en el bloque «Resultado posquirúrgico» del cierre de la cirugía. */
export type EleccionResultado = "en_espera" | "no_aplica" | null;

/**
 * Cómo queda el resultado al cerrar la cirugía: lo elegido con un toque manda («Aún no hay» o «No
 * aplica»); si no, con alguna foto se cierra con ellas; sin nada, null: no se toca el pendiente
 * (queda abierto, como antes de 1129). Nunca detiene el guardado.
 */
export function decisionDelResultado(
  eleccion: EleccionResultado,
  fotos: number,
): "fotos" | "en_espera" | "no_aplica" | null {
  if (eleccion) return eleccion;
  return fotos > 0 ? "fotos" : null;
}
