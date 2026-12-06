/** Textos de interfaz de los enumerados del censo (una sola fuente para pantallas e impreso). */
import type {
  DecisionPendiente,
  EstadoVisible,
  LadoDiagnostico,
  MedioEgreso,
  TareaPreparacion,
  ValorActualizacion,
  ResultadoValoracion,
  SalidaOperado,
  TipoEgreso,
  TipoPendiente,
  ViaIngreso,
} from "./tipos";
import { leyendaPendiente, type AsignacionPendiente } from "./solicitud";
import { textoRecabar, type SolicitudPendiente } from "./ciclo";
import { leyendaHilo, textoHilo, type NodoHilo } from "./hilo";
import {
  donacionDe,
  esEscrito,
  interconsultaDe,
  nombreDonadores,
  nombreInterconsulta,
} from "./pedido";

export const ETIQUETA_ESTADO: Record<EstadoVisible, string> = {
  recien_ingresado: "Recién ingresado",
  // Un recién ingresado con más de 12 h y el protocolo incompleto (no se guarda; reglas.ts).
  en_protocolo: "Completar protocolo",
  listo_para_programar: "Listo para programar",
  programado: "Programado",
  en_evolucion: "En evolución",
  prealta: "Prealta",
  listo_para_alta: "Listo para alta",
  alta_demorada: "Alta demorada",
};

/** Nombre corto para chips angostos (solo los que lo necesitan; el resto usa ETIQUETA_ESTADO). */
export const ETIQUETA_ESTADO_CORTA: Partial<Record<EstadoVisible, string>> = {
  en_protocolo: "En protocolo",
};

export const ETIQUETA_PENDIENTE: Record<TipoPendiente, string> = {
  labs_prequirurgicos: "Pedir laboratorios prequirúrgicos",
  // «¿Ya se tomaron?» de antes de 0401: se lee como el segundo tiempo de los laboratorios.
  labs_tomados: "Recabar laboratorios",
  ecg: "Electrocardiograma",
  rx_lesion: "Radiografía de la lesión",
  rx_torax: "Tele de tórax",
  vpo: "Valoración preoperatoria (VPO)",
  vpa: "Valoración preanestésica (VPA)",
  tomar_tsh: "Tomar TSH",
  hb_posquirurgica: "Hb posquirúrgica",
  // «Radiografía de control» pasó a «Estudio de imagen» (decisión 4 del 3 dic): concluye con la
  // solicitud de rayos X; después incluirá tomografía u otro estudio especial.
  rx_control: "Estudio de imagen",
  actualizar_labs: "Actualizar laboratorios",
  donadores: "Donadores de sangre",
  transfundir: "Transfundir",
  curacion: "Curación",
  envio_tercer_nivel: "Traslado a otra unidad",
  a_cargo_otro_servicio: "A cargo de otro servicio",
  // Los escritos sin formato (u2: «pendiente simple»; los de texto de antes también lo son).
  otro: "Pendiente simple",
  preguntar_cronicas: "Preguntar enfermedades crónicas",
  preguntar_alergias: "Preguntar alergias",
  preguntar_anticoagulante: "Preguntar si toma anticoagulante",
  lab_especial: "Laboratorio especial",
  solicitar_ambulancia: "Solicitar ambulancia",
  codigo_cie10: "Anotar código CIE-10",
  complemento_diagnostico: "Escribir complemento diagnóstico",
  preguntar_cirugia: "¿Va a requerir cirugía?",
  anotar_cama: "Anotar la cama del otro servicio",
  programar_cirugia: "Programar cirugía",
  interconsulta: "Valoración o interconsulta",
  // La interconsulta a otra unidad es la interconsulta «fuera de la unidad» (u2): esto es el envío.
  otra_unidad: "Envío a otra unidad",
  hoja_quirurgica: "Imprimir hoja quirúrgica",
  consentimiento: "Consentimiento informado",
  // «Pedir material de síntesis tiene que generar: imprimir la solicitud y entregarla» (Ángel, t3).
  material_osteosintesis: "Pedir material de osteosíntesis",
  // Lo que pidió un valorador (0460): estudio de gabinete o especial, y esperar a que mejore.
  estudio_gabinete: "Estudio de gabinete",
  en_condiciones: "Revisar si ya está en condiciones",
};

/**
 * Pendientes rápidos de «Agregar pendiente», del más frecuente al menos (decisión 4 del 3 dic; z1,
 * Ángel 5-dic): los 8 a la vista, en rejilla de dos columnas y sin «Más». Uno por cada formato que
 * se pide suelto, más Donadores (con la solicitud de hemoderivados desde t5, 0551) y Curación (sin
 * formato: se cierra con nota).
 *  - Hoja quirúrgica y consentimiento ya no son rápidos: «son del flujo de cirugías» (Ángel) y salen
 *    en paquete con «Programar cirugía» (`FORMATOS_DE_PENDIENTE.programar_cirugia`).
 *  - La Hb posquirúrgica tampoco: nace sola (ingreso posquirúrgico, regreso de quirófano) y a mano
 *    se pide dentro de «¿Qué es?» → Laboratorio («se podría agrupar dentro de laboratorios»).
 * Los tipos siguen existiendo: los pendientes abiertos de esos tipos funcionan como siempre.
 */
export const PENDIENTES_RAPIDOS: readonly TipoPendiente[] = [
  "actualizar_labs",
  "rx_control",
  "interconsulta",
  "transfundir",
  "curacion",
  "material_osteosintesis",
  "otra_unidad",
  "donadores",
];

/** Texto corto del rápido (la casilla): «Laboratorios», «Estudio de imagen»… */
export const ETIQUETA_RAPIDO: Partial<Record<TipoPendiente, string>> = {
  actualizar_labs: "Laboratorios",
  rx_control: "Estudio de imagen",
  interconsulta: "Valoración o interconsulta",
  transfundir: "Transfundir",
  curacion: "Curación",
  material_osteosintesis: "Material de osteosíntesis",
  otra_unidad: "Envío a otra unidad",
  donadores: "Donadores",
};

export const ETIQUETA_VIA: Record<ViaIngreso, string> = {
  posquirurgico: "Posquirúrgico",
  urgencias: "Urgencias",
  otro_servicio: "De otro servicio",
  consulta_externa: "Consulta externa",
};

export const ETIQUETA_EGRESO: Record<TipoEgreso, string> = {
  alta: "Alta",
  defuncion: "Defunción",
  traslado: "Traslado a otra unidad",
  alta_voluntaria: "Alta voluntaria",
  cambio_servicio: "Pasa a otro servicio",
  registro_invalido: "Registro anulado o retirado por error",
};

export const ETIQUETA_SALIDA: Record<SalidaOperado, string> = {
  alta: "Alta",
  prealta: "Prealta (24 h)",
  en_evolucion: "En evolución",
};

export const ETIQUETA_RESULTADO_VALORACION: Record<ResultadoValoracion, string> = {
  apto: "Apto",
  no_apto: "No apto",
  apto_con_recomendaciones: "Apto con recomendaciones",
};

/**
 * Texto de un pendiente abierto, como se lee en ficha, censo, listas y entrega: el suyo y, si lo
 * pidió un médico de base (0352), su leyenda («Tele de tórax · Solicitado por Dra. Cámara»; para el
 * residente asignado, «… · Para ti · lo pidió Dra. Cámara»). Recibe solo lo que tenga a mano:
 * sin `datos` ni `asignacion`, es el texto de siempre.
 */
export function textoPendiente(p: {
  tipo: TipoPendiente;
  descripcion: string | null;
  /** Lo propio del pendiente (0352, u2): sin ellos se lee el texto de su tipo. */
  datos?: unknown;
  asignacion?: AsignacionPendiente | null;
  solicitud?: SolicitudPendiente | null;
  hilo?: NodoHilo | null;
}): string {
  const base = textoBasePendiente(p);
  const leyenda = [leyendaHilo(p.hilo), leyendaPendiente(p)].filter(Boolean).join(" · ");
  return leyenda ? `${base} · ${leyenda}` : base;
}

/**
 * Texto de un pendiente abierto: el suyo si es libre o lleva motivo, si no el del tipo. Un pendiente
 * de solicitud en su segundo tiempo se lee según ese tiempo («Recabar laboratorios», 0401).
 */
export function textoBasePendiente(p: {
  tipo: TipoPendiente;
  descripcion: string | null;
  solicitud?: SolicitudPendiente | null;
  hilo?: NodoHilo | null;
  datos?: unknown;
}): string {
  // La VPO/VPA viva y sus interconsultas se leen según su fase (0462): «Solicitar revaloración…».
  const delHilo = p.hilo ? textoHilo(p.hilo) : null;
  if (delHilo) return delHilo;
  const recabar = textoRecabar(p);
  if (recabar) return recabar;
  // Renació porque vencieron los anteriores (0155): "… · los anteriores vencieron".
  if (p.descripcion && p.tipo === "labs_prequirurgicos") {
    return `${ETIQUETA_PENDIENTE[p.tipo]} · ${p.descripcion.charAt(0).toLowerCase()}${p.descripcion.slice(1)}`;
  }
  // Escrito a mano con su categoría (u2): «Solicitar PCR de tuberculosis» se llama así.
  if (p.descripcion && esEscrito(p.datos)) return p.descripcion;
  // La interconsulta con su servicio: «Interconsulta a Medicina Interna» (u2).
  if (p.tipo === "interconsulta" && p.descripcion)
    return nombreInterconsulta(p.descripcion, interconsultaDe(p.datos)?.ambito);
  if (p.tipo === "donadores") {
    const d = donacionDe(p.datos);
    if (d) return nombreDonadores(d.paquetes, d.tipoSangre);
  }
  if (
    p.descripcion &&
    (p.tipo === "otro" ||
      p.tipo === "a_cargo_otro_servicio" ||
      p.tipo === "lab_especial" ||
      p.tipo === "otra_unidad" ||
      p.tipo === "rx_control" ||
      p.tipo === "estudio_gabinete" ||
      // El material que se pidió (texto libre de «Iniciar protocolo quirúrgico» o de la ficha).
      p.tipo === "material_osteosintesis" ||
      // Lo que se pidió con la Hb posquirúrgica (ingreso, ronda del 2-dic).
      p.tipo === "hb_posquirurgica")
  ) {
    if (p.tipo === "otro") return p.descripcion;
    return `${ETIQUETA_PENDIENTE[p.tipo]}: ${p.descripcion}`;
  }
  return ETIQUETA_PENDIENTE[p.tipo];
}

/** Grupos de "Hoy en el piso" (igual que app.grupo_pendiente), con su texto. */
export type GrupoPendiente =
  | "laboratorios"
  | "hb_posquirurgica"
  | "rayos_x"
  | "ecg"
  | "vpo"
  | "vpa"
  | "tercer_nivel"
  | "interconsultas"
  | "quirofano"
  | "curaciones"
  | "sangre"
  | "preguntas"
  | "ambulancia"
  | "otro_servicio"
  | "programar"
  | "otros";

export const GRUPO_PENDIENTE: Record<TipoPendiente, GrupoPendiente> = {
  labs_prequirurgicos: "laboratorios",
  labs_tomados: "laboratorios",
  actualizar_labs: "laboratorios",
  tomar_tsh: "laboratorios",
  lab_especial: "laboratorios",
  hb_posquirurgica: "hb_posquirurgica",
  rx_torax: "rayos_x",
  rx_lesion: "rayos_x",
  rx_control: "rayos_x",
  ecg: "ecg",
  vpo: "vpo",
  vpa: "vpa",
  envio_tercer_nivel: "tercer_nivel",
  curacion: "curaciones",
  donadores: "sangre",
  transfundir: "sangre",
  preguntar_cronicas: "preguntas",
  preguntar_alergias: "preguntas",
  preguntar_anticoagulante: "preguntas",
  codigo_cie10: "preguntas",
  complemento_diagnostico: "preguntas",
  preguntar_cirugia: "preguntas",
  solicitar_ambulancia: "ambulancia",
  a_cargo_otro_servicio: "otro_servicio",
  anotar_cama: "otro_servicio",
  programar_cirugia: "programar",
  otro: "otros",
  interconsulta: "interconsultas",
  otra_unidad: "tercer_nivel",
  hoja_quirurgica: "quirofano",
  consentimiento: "quirofano",
  material_osteosintesis: "quirofano",
  estudio_gabinete: "interconsultas",
  en_condiciones: "otros",
};

export const ETIQUETA_GRUPO: Record<GrupoPendiente | "sin_actualizar_hoy", string> = {
  laboratorios: "Laboratorios",
  hb_posquirurgica: "Hb posquirúrgica",
  rayos_x: "Rayos X",
  ecg: "Electrocardiograma",
  vpo: "VPO",
  vpa: "VPA",
  tercer_nivel: "Otra unidad",
  interconsultas: "Interconsultas",
  quirofano: "Para quirófano",
  curaciones: "Curaciones",
  sangre: "Donadores y transfusión",
  preguntas: "Preguntas pendientes del ingreso",
  ambulancia: "Ambulancias por pedir",
  otro_servicio: "A cargo de otro servicio",
  programar: "Por programar",
  otros: "Otros",
  sin_actualizar_hoy: "Sin actualizar hoy",
};

/**
 * «Envíos a tercer nivel» pasó a «Traslados a otra unidad» (1 dic, 0207): las estancias que ya
 * tenían el motivo con el texto anterior se leen con el nuevo.
 */
export const MOTIVO_ESPERA_TRASLADO = "Espera de traslado a otra unidad";
const MOTIVO_ESPERA_TRASLADO_ANTERIOR = "Espera de envío a tercer nivel";
export function motivoVigente(motivo: string | null): string | null {
  return motivo === MOTIVO_ESPERA_TRASLADO_ANTERIOR ? MOTIVO_ESPERA_TRASLADO : motivo;
}

/** Motivos de un toque para "En evolución" (igual que app.motivos_en_evolucion). */
export const MOTIVOS_EN_EVOLUCION: readonly string[] = [
  "Manejo médico",
  "Vigilancia posquirúrgica",
  "Complicación posquirúrgica",
  "Se agravó",
  "A cargo de otro servicio",
  "Espera de estudio",
  "Espera de traslado a otra unidad",
];

/** Laboratorios especiales que pide interna o anestesia (más "otro" con texto). */
export const LABS_ESPECIALES: readonly string[] = ["Tiempos de coagulación", "Enzimas hepáticas"];

export const ETIQUETA_LADO: Record<LadoDiagnostico, string> = {
  derecho: "Derecho",
  izquierdo: "Izquierdo",
  bilateral: "Bilateral",
  no_aplica: "No aplica",
};

/** " derecho" · " izquierdo" · " bilateral" para seguir al diagnóstico; nada sin lado o si no aplica. */
export function sufijoLado(lado: LadoDiagnostico | null | undefined): string {
  return lado && lado !== "no_aplica" ? ` ${ETIQUETA_LADO[lado].toLowerCase()}` : "";
}

export const ETIQUETA_MEDIO_EGRESO: Record<MedioEgreso, string> = {
  propios_medios: "Por sus medios",
  ambulancia: "Ambulancia",
};

export const ETIQUETA_VALOR_ACTUALIZACION: Record<ValorActualizacion, string> = {
  sigue_igual: "Sigue igual",
  mejoro: "Mejoró",
  empeoro: "Empeoró",
  puede_irse: "Ya puede irse",
  regresa_ortopedia: "Regresa a Ortopedia",
};

export const ETIQUETA_DECISION: Record<DecisionPendiente, string> = {
  hecho: "Hecho",
  no_aplica: "Ya no aplica",
  consulta_externa: "Se resuelve en consulta externa",
  anulado: "Anulado",
};

/**
 * Motivos de anular un pendiente agregado por error (0141): lista de un toque más "Otro" con su
 * texto. La base guarda el texto en cierre_nota y la clave en datos.anulado.motivo.
 */
export type MotivoAnulacion = "repetido" | "paciente_equivocado" | "no_se_pidio" | "otro";
export const MOTIVOS_ANULACION: readonly { valor: MotivoAnulacion; etiqueta: string }[] = [
  { valor: "repetido", etiqueta: "Repetido" },
  { valor: "paciente_equivocado", etiqueta: "Paciente equivocado" },
  { valor: "no_se_pidio", etiqueta: "No se pidió" },
  { valor: "otro", etiqueta: "Otro" },
];

export const ETIQUETA_TAREA_PREPARACION: Record<TareaPreparacion, string> = {
  ayuno: "Indicar ayuno",
  indicaciones: "Indicaciones prequirúrgicas",
  suspender_anticoagulante: "Suspender anticoagulante",
  antibiotico: "Antibiótico profiláctico",
};

export const ETIQUETA_TRATANTE_MODO: Record<
  "quien_ingresa" | "rol_al_ingresar" | "rol_al_asignar_cama",
  string
> = {
  quien_ingresa: "El médico de base que ingresa se queda al paciente",
  rol_al_ingresar: "Por rol, al ingresar",
  rol_al_asignar_cama: "Por rol, al asignarle cama (mientras tanto, quien lo ingresó)",
};

/** Sugerencias de un toque para el motivo de "grave" (igual que app.motivos_grave); el motivo es texto libre. */
export const MOTIVOS_GRAVE: readonly string[] = [
  "Posinfartado",
  "Traumatismo craneoencefálico",
  "Derrame pleural",
];
