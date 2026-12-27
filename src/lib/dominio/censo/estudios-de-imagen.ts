/**
 * Fotos del estudio de imagen con su vista (1129): la radiografía AP y la lateral, y los cortes
 * representativos de TAC o resonancia. Se toman al ingresar («Fotos del estudio de la lesión») y al
 * cerrar la cirugía («Resultado posquirúrgico · AP y lateral»); quedan ligadas a su pendiente
 * (rx_lesion o rx_control) y la tarjeta del paciente las lee para el antes y el después. Esta es la
 * única fuente de las reglas de esas fotos: la tarjeta (placas y comparativa), el ingreso y el
 * cierre de Quirófano leen de aquí.
 *
 * Qué es cada foto (`momento`, lo dice app.adjunto_json):
 *  - 'lesion': del pendiente «Radiografía de la lesión» (rx_lesion), el antes.
 *  - 'resultado': del «Estudio de imagen» que nació al operar (con `cirugia_id`) o del resultado
 *    que se trae al ingreso posquirúrgico; el después.
 *  - 'control': de cualquier otro «Estudio de imagen» (rx_control) pedido después.
 * Las fotos de antes de 1129 no tienen vista (null) y su momento se deduce del pendiente.
 * Sin pantalla, sin reloj, sin almacenamiento.
 */
import type { Adjunto, FotosDePendiente, ModalidadEstudio } from "./laboratorios";

export type VistaEstudio = "ap" | "lateral" | "corte";
export type MomentoEstudio = "lesion" | "resultado" | "control";
/** El tipo de estudio que se elige con un toque; la radiografía es la de omisión. */
export type TipoEstudioImagen = "rx" | "tac" | "rm";

export const TIPOS_ESTUDIO_IMAGEN: readonly { clave: TipoEstudioImagen; titulo: string }[] = [
  { clave: "rx", titulo: "Radiografía" },
  { clave: "tac", titulo: "TAC" },
  { clave: "rm", titulo: "Resonancia" },
];

/** El tipo con que abre la hoja, según cómo se pidió: «TAC de tobillo», «Resonancia de rodilla»; si no lo dice, radiografía. */
export function tipoPedido(nombre: string | null | undefined): TipoEstudioImagen {
  const n = (nombre ?? "").toLowerCase();
  // El primero que se nombra: «Rx y TAC de tobillo» abre en Radiografía.
  const m = /\b(rx|radiograf|placa|tac\b|tc\b|tomograf|rmn?\b|irm\b|resonancia)/.exec(n)?.[1] ?? "";
  return /^(tac|tc|tomograf)$/.test(m) ? "tac" : /^(rm|rmn|irm|resonancia)$/.test(m) ? "rm" : "rx";
}

export const ETIQUETA_VISTA: Readonly<Record<VistaEstudio, string>> = {
  ap: "AP",
  lateral: "Lateral",
  corte: "Corte",
};

/** Cómo se nombra cada momento (largo, en la placa; corto, en el selector de controles). */
export const NOMBRE_MOMENTO: Readonly<Record<MomentoEstudio, { largo: string; corto: string }>> = {
  lesion: { largo: "Lesión", corto: "Lesión" },
  resultado: { largo: "Resultado posquirúrgico", corto: "Resultado" },
  control: { largo: "Rx de control", corto: "Control" },
};

const ORDEN_VISTA: readonly VistaEstudio[] = ["ap", "lateral", "corte"];

/** La vista que corresponde a cada tipo: AP y lateral, de radiografía; el corte, de TAC o RM. */
export const vistaValida = (vista: VistaEstudio, modalidad: ModalidadEstudio | null) =>
  vista === "corte" ? modalidad === "tac" || modalidad === "rm" : modalidad === "rx";

/**
 * La vista de una foto: la que guardó la base (1129); sin ella, un TAC o una resonancia es un
 * corte. Si no, sin vista (las radiografías de antes: «Foto 1 / Foto 2», sin adivinar).
 */
export function vistaDe(a: Pick<Adjunto, "vista" | "modalidad">): VistaEstudio | null {
  if (a.vista) return a.vista;
  if (a.modalidad === "tac" || a.modalidad === "rm") return "corte";
  return null;
}

/** El momento de una foto: lo que dice la base o, en las de antes, el tipo de su pendiente. */
export function momentoDeFoto(a: Adjunto): MomentoEstudio | null {
  if (a.tipo !== "estudio") return null;
  if (a.momento) return a.momento;
  if (a.pendiente_tipo === "rx_lesion") return "lesion";
  if (a.pendiente_tipo === "rx_control") return a.cirugia_id ? "resultado" : "control";
  return null;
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

// ── Las placas de la tarjeta: la lesión contra el resultado o el control ─────────────

const cuandoDe = (a: Pick<Adjunto, "subido_en" | "creado_en">) => a.subido_en ?? a.creado_en;
const porSubida = (a: Adjunto, b: Adjunto) => cuandoDe(a).localeCompare(cuandoDe(b));

/** Un estudio con foto: un pendiente rx_lesion o rx_control y sus fotos vivas. */
export interface EstudioDeImagen {
  pendienteId: string;
  tipo: "rx_lesion" | "rx_control";
  /** Lesión; en los rx_control, resultado posquirúrgico (cierre de la cirugía) o control. */
  momento: MomentoEstudio;
  /** La foto más reciente del estudio (ISO). */
  fecha: string;
  /** Vivas, por orden de subida (la primera, la más vieja). */
  fotos: Adjunto[];
}

export interface PlacasDelPaciente {
  /** El estudio de la lesión con fotos más reciente (null: sin foto). */
  lesion: EstudioDeImagen | null;
  /** Resultados y controles con foto, del más viejo al más reciente. */
  controles: EstudioDeImagen[];
  /** El pendiente de la lesión donde se sube su foto (el de las fotos, o el más reciente). */
  pendienteLesion: string | null;
}

function estudio(f: FotosDePendiente): EstudioDeImagen | null {
  const fotos = f.fotos.filter((a) => !a.anulado_en).sort(porSubida);
  if (!fotos.length) return null;
  const tipo = f.tipo as "rx_lesion" | "rx_control";
  const ultima = fotos[fotos.length - 1];
  return {
    pendienteId: f.pendiente_id,
    tipo,
    momento:
      tipo === "rx_lesion"
        ? "lesion"
        : momentoDeFoto({ ...ultima, pendiente_tipo: ultima.pendiente_tipo ?? tipo }) ===
            "resultado"
          ? "resultado"
          : "control",
    fecha: cuandoDe(ultima),
    fotos,
  };
}

/** La lesión y los controles, de lo que lee `app.fotos_de_pendientes`. */
export function placasDelPaciente(lista: readonly FotosDePendiente[]): PlacasDelPaciente {
  const lesiones = lista.filter((f) => f.tipo === "rx_lesion");
  const conFoto = lesiones
    .map(estudio)
    .filter((e): e is EstudioDeImagen => e !== null)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  const lesion = conFoto.at(-1) ?? null;
  const masNuevo = [...lesiones].sort((a, b) => a.creado_en.localeCompare(b.creado_en)).at(-1);
  const controles = lista
    .filter((f) => f.tipo === "rx_control")
    .map(estudio)
    .filter((e): e is EstudioDeImagen => e !== null)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  return {
    lesion,
    controles,
    pendienteLesion: lesion?.pendienteId ?? masNuevo?.pendiente_id ?? null,
  };
}

/** Por omisión, el más reciente, sea resultado o control (Ángel). -1 si no hay. */
export function controlPorOmision(controles: readonly EstudioDeImagen[]): number {
  return controles.length - 1;
}

/** El control elegido, si sigue existiendo; si no (se anuló, cambió de paciente), el de omisión. */
export function controlElegido(
  controles: readonly EstudioDeImagen[],
  elegido: string | null,
): EstudioDeImagen | null {
  return (
    controles.find((c) => c.pendienteId === elegido) ??
    controles[controlPorOmision(controles)] ??
    null
  );
}

/** Una pareja que se ve a la vez: la lesión y su control en la misma vista (o el mismo lugar). */
export interface OpcionPlaca {
  clave: string;
  /** «AP», «Lateral», «Corte», «Foto 2» (o «Foto» si es la única). */
  etiqueta: string;
  vista: VistaEstudio | null;
  lesion: Adjunto | null;
  control: Adjunto | null;
}

const ultimaCon = (fotos: readonly Adjunto[], v: VistaEstudio) =>
  [...fotos].reverse().find((a) => vistaDe(a) === v) ?? null;

/**
 * Las parejas que se pueden ver, en orden. Con vista: una por cada vista de la lesión (o del control,
 * si la lesión aún no tiene foto), AP con AP, lateral con lateral (la más reciente de cada vista);
 * el corte (TAC, resonancia) con la radiografía de control (AP si la hay). Las fotos sin vista de un
 * estudio que sí tiene vistas salen al final como «Foto N». Sin ninguna vista: «Foto 1», «Foto 2»…
 * por orden de subida, la N con la N (o con la última, si de un lado hay menos).
 */
export function opcionesDePlaca(
  lesion: readonly Adjunto[],
  control: readonly Adjunto[],
): OpcionPlaca[] {
  const L = [...lesion].sort(porSubida);
  const C = [...control].sort(porSubida);
  const conVista = [...L, ...C].some((a) => vistaDe(a) !== null);
  if (!conVista) {
    const n = Math.max(L.length, C.length);
    return Array.from({ length: n }, (_, i) => ({
      clave: `foto-${i + 1}`,
      etiqueta: n === 1 ? "Foto" : `Foto ${i + 1}`,
      vista: null,
      lesion: L[i] ?? L.at(-1) ?? null,
      control: C[i] ?? C.at(-1) ?? null,
    }));
  }
  const base = L.length ? L : C;
  const vistas = ORDEN_VISTA.filter((v) => base.some((a) => vistaDe(a) === v));
  const sinVistaL = L.filter((a) => vistaDe(a) === null);
  const sinVistaC = C.filter((a) => vistaDe(a) === null);
  const opciones: OpcionPlaca[] = vistas.map((v) => {
    let ctl = ultimaCon(C, v);
    if (!ctl && v === "corte")
      ctl = ultimaCon(C, "ap") ?? ultimaCon(C, "lateral") ?? sinVistaC[0] ?? null;
    if (!ctl && v !== "corte") ctl = sinVistaC[0] ?? null;
    return {
      clave: v,
      etiqueta: ETIQUETA_VISTA[v],
      vista: v,
      lesion: ultimaCon(L, v),
      control: ctl,
    };
  });
  const sueltas = L.length ? sinVistaL : sinVistaC;
  sueltas.forEach((a, i) => {
    opciones.push({
      clave: `foto-${i + 1}`,
      etiqueta: `Foto ${i + 1}`,
      vista: null,
      lesion: L.length ? a : null,
      control: L.length ? (sinVistaC[i] ?? null) : a,
    });
  });
  return opciones;
}

/**
 * Una sola proyección es válida (no es error ni pendiente, Ángel): si la lesión tiene AP y no
 * lateral (o al revés), la tarjeta ofrece agregar la que falta. Sin vistas marcadas, nada.
 */
export function proyeccionQueFalta(lesion: readonly Adjunto[]): "ap" | "lateral" | null {
  const ap = lesion.some((a) => vistaDe(a) === "ap");
  const lat = lesion.some((a) => vistaDe(a) === "lateral");
  if (ap && !lat) return "lateral";
  if (lat && !ap) return "ap";
  return null;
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

// ── El hueco de la lesión en la tarjeta ──────────────────────────────────────────

/**
 * Qué dice el lugar de la lesión cuando no hay foto (con el dato que guarda 1129):
 *  - 'sin_estudio': su «Radiografía de la lesión» sigue abierta porque ingresó sin estudio; el
 *    texto es el motivo («El estudio se está tomando», «Urgencia: no hubo tiempo» o el escrito).
 *  - 'no_aplica': no hay ninguna abierta y todas se cerraron «No aplica» (o se cancelaron).
 *  - null: lo de siempre (subir la foto en su pendiente).
 */
export type HuecoDeLesion = { tipo: "sin_estudio"; motivo: string } | { tipo: "no_aplica" } | null;

export function huecoDeLesion(
  abiertos: readonly { tipo: string; datos?: Record<string, unknown> | null }[],
  historial: readonly { tipo: string; estado: string; cierre_decision: string | null }[],
): HuecoDeLesion {
  const abiertas = abiertos.filter((p) => p.tipo === "rx_lesion");
  for (const p of abiertas) {
    const s = p.datos?.sin_estudio as { motivo?: unknown; texto?: unknown } | undefined;
    const motivo = MOTIVOS_SIN_ESTUDIO.find((m) => m.clave === s?.motivo)?.clave;
    if (motivo)
      return {
        tipo: "sin_estudio",
        motivo: textoMotivoSinEstudio(motivo, typeof s?.texto === "string" ? s.texto : null),
      };
  }
  if (abiertas.length) return null;
  const lesion = historial.filter((r) => r.tipo === "rx_lesion");
  if (
    lesion.length > 0 &&
    lesion.every((r) => r.cierre_decision === "no_aplica" || r.estado === "cancelado")
  )
    return { tipo: "no_aplica" };
  return null;
}
