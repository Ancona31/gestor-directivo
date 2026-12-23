/**
 * Formulario de cierre de una cirugía (quirofano-dia.md §3; maqueta `quirofano-dia-y-hojas.html`,
 * «Cierre por QR»). Puro: estado, lo que falta y lo que se manda a la base (`app.fn_cerrar_cirugia`
 * y `app.fn_suspender`, 0941). El mismo formulario sirve al QR y a «Cerrar a mano».
 *
 * Empieza con «¿Se operó?» (el jefe, 16-dic: el cierre resuelve los tres desenlaces en la misma
 * pantalla): Sí, o «No se operó» → se suspendió o se canceló, con su causa oficial. Cuando ya es su
 * día viene en «Sí» (el caso común; la herida, en cambio, nunca viene marcada).
 *
 * Caso normal en 6 toques: Sí (la planeada) · No (complicaciones) · 200 ml · tipo de herida · Usé
 * todo lo pedido · Guardar. Horas, quién operó (el programado; si no hay, se pide: 1241, y nunca se
 * propone a quien captura) y cirugía mayor ya vienen puestos; el tipo de herida
 * NUNCA viene marcado (Ángel, 10-dic: «que el médico elija»). El paciente internado dice además
 * «¿Cómo sale?» (el jefe, 15-dic: lo decide quien operó, no Piso; 0964): un toque más, y en
 * evolución, por qué (las razones de Piso más «Por petición del médico de base», con su razón).
 *
 * El de consulta externa dice «¿A dónde va?» (Ángel, 23-dic): viene contestado según la solicitud
 * (cero toques en el caso normal) y, si se queda, entra solo a la bitácora al guardar.
 */
import { errorComplemento } from "../complemento";
import type { GrupoCausa, TipoNoRealizada } from "./causas";
import { causasDe } from "./causas";

export type Herida = "limpia" | "limpia_contaminada" | "contaminada" | "sucia_infectada";

export const HERIDAS: readonly { clave: Herida; texto: string }[] = [
  { clave: "limpia", texto: "Limpia" },
  { clave: "limpia_contaminada", texto: "Limpia contaminada" },
  { clave: "contaminada", texto: "Contaminada" },
  { clave: "sucia_infectada", texto: "Sucia o infectada" },
];

export const AYUDA_HERIDA =
  "Limpia: sin infección y sin abrir vía respiratoria, digestiva ni urinaria; por ejemplo, una prótesis o una fractura cerrada. Limpia contaminada o contaminada: por ejemplo, una fractura expuesta, según el tiempo que lleva y qué tan sucia llegó. Sucia o infectada: hay pus o infección; por ejemplo, el aseo quirúrgico de una herida infectada.";

/** Rápidos del sangrado (ml). */
export const SANGRADO_RAPIDO: readonly number[] = [50, 100, 200, 300, 500];

/** La Hb de control se pide sola solo si el sangrado pasa de 100 ml (Ángel, 11-dic). */
export const pideHb = (ml: number | null) => ml !== null && ml > 100;

/** «¿Cómo sale?» del internado: la salida del operado de Piso (`public.salida_operado`). */
export type SaleOperado = "alta" | "prealta" | "en_evolucion";

export const SALIDAS_OPERADO: readonly { clave: SaleOperado; texto: string; nota: string }[] = [
  { clave: "alta", texto: "Alta", nota: "se va hoy" },
  { clave: "prealta", texto: "Prealta", nota: "se queda 24 h" },
  { clave: "en_evolucion", texto: "En evolución", nota: "aún no se sabe" },
];

/** Por qué sigue en evolución: las de Piso y «Por petición del médico de base» (con su razón). */
export type RazonEvolucion =
  "complicacion" | "se_agravo" | "otro_servicio" | "traslado" | "peticion_base";

export const RAZONES_EVOLUCION: readonly { clave: RazonEvolucion; texto: string }[] = [
  { clave: "complicacion", texto: "Complicación" },
  { clave: "se_agravo", texto: "Se agravó" },
  { clave: "otro_servicio", texto: "A cargo de otro servicio" },
  { clave: "traslado", texto: "Traslado a otra unidad" },
  { clave: "peticion_base", texto: "Por petición del médico de base" },
];

/** A dónde va el de consulta externa al terminar (`cirugias.destino_tras_cirugia`, 1260). */
export type Destino = "interna" | "casa" | "defuncion";

export const DESTINOS: readonly { clave: Destino; texto: string; nota: string }[] = [
  { clave: "interna", texto: "Se queda internado", nota: "Entra a la bitácora y espera cama" },
  { clave: "casa", texto: "Se va a casa", nota: "No genera ingreso" },
  { clave: "defuncion", texto: "Falleció", nota: "Cuenta como egreso del servicio" },
];

/** Cómo se queda el que se interna; lo decide quien operó, no Piso. */
export type ComoSeQueda = "en_evolucion" | "prealta";

/** Ayuda donde se elige al cirujano (Ángel, 23-dic). */
export const AYUDA_CIRUJANO =
  "Solo el jefe y los médicos de base. Si operó un residente, elige al médico responsable. Un suplente se da de alta como médico de base.";

/** Paso de las horas de entrada y salida (minutos). */
export const PASO_MINUTOS = 5;

export interface RenglonMaterial {
  clave: string | null;
  descripcion: string;
  /** Lo que se pidió. */
  pedido: number;
  cantidad: number;
  usado: boolean;
}

export interface EstadoCierre {
  realizada: boolean | null;
  planeada: boolean | null;
  /** La que se hizo, si no fue la planeada (buscador CIE-9). */
  /** Lo que se hizo: código, complemento (texto) y descripción del catálogo (solo para mostrar). */
  realizadaCie9: { codigo: string; texto: string; descripcion?: string } | null;
  complicaciones: boolean | null;
  complicacionesTexto: string;
  sangrado: number | "otro" | null;
  sangradoOtro: string;
  /** Instantes (ms desde la época). */
  entrada: number;
  salida: number;
  cirujanoId: string | null;
  mayor: boolean;
  herida: Herida | null;
  material: RenglonMaterial[];
  /** Internado (estancia viva): pregunta «¿Cómo sale?». */
  internado: boolean;
  sale: SaleOperado | null;
  razon: RazonEvolucion | null;
  razonTexto: string;
  /** Consulta externa sin internamiento: pregunta «¿A dónde va?». */
  pideDestino: boolean;
  destino: Destino | null;
  como: ComoSeQueda;
  /** Hora de la defunción, «HH:MM» en la zona de la unidad; nunca viene puesta. */
  horaDefuncion: string;
  zona: string | undefined;
  // No se realizó
  tipo: TipoNoRealizada | null;
  grupo: GrupoCausa | null;
  causa: string | null;
  nota: string;
}

export interface InicioCierre {
  /** Programación: inicio y fin (ISO); sin ellos (urgencia), las horas arrancan de `ahora`. */
  inicio: string | null;
  fin: string | null;
  cirujanoId: string | null;
  mayor: boolean;
  material: readonly { clave: string | null; descripcion: string; cantidad: number }[];
  ahora: number;
  internado?: boolean;
  /** Ya es su día (se puede cerrar): «¿Se operó?» viene en «Sí». */
  cerrable?: boolean;
  /**
   * Consulta externa: lo que dice la solicitud, o null si hay que preguntarlo (cierre tardío: quizá
   * ya se fue). Sin definir, no se pregunta.
   */
  destino?: "interna" | "casa" | null;
  zona?: string;
}

const redondear = (ms: number) => Math.round(ms / 60_000 / PASO_MINUTOS) * PASO_MINUTOS * 60_000;

export function estadoInicial(d: InicioCierre): EstadoCierre {
  const ini = d.inicio ? Date.parse(d.inicio) : NaN;
  const fin = d.fin ? Date.parse(d.fin) : NaN;
  const salida = Number.isFinite(fin) ? fin : redondear(d.ahora);
  const entrada = Number.isFinite(ini) ? ini : salida - 2 * 60 * 60_000;
  return {
    realizada: d.cerrable === true ? true : null,
    planeada: null,
    realizadaCie9: null,
    complicaciones: null,
    complicacionesTexto: "",
    sangrado: null,
    sangradoOtro: "",
    entrada,
    salida,
    cirujanoId: d.cirujanoId,
    mayor: d.mayor,
    herida: null,
    material: d.material.map((m) => ({
      clave: m.clave,
      descripcion: m.descripcion,
      pedido: m.cantidad,
      cantidad: m.cantidad,
      usado: false,
    })),
    internado: d.internado === true,
    sale: null,
    razon: null,
    razonTexto: "",
    pideDestino: d.destino !== undefined,
    destino: d.destino ?? null,
    como: "en_evolucion",
    horaDefuncion: "",
    zona: d.zona,
    tipo: null,
    grupo: null,
    causa: null,
    nota: "",
  };
}

/** Mililitros capturados (rápido u «Otro»), o null. */
export function sangradoMl(e: EstadoCierre): number | null {
  if (e.sangrado === null) return null;
  if (e.sangrado !== "otro") return e.sangrado;
  const n = Number(e.sangradoOtro.trim());
  return Number.isInteger(n) && n >= 0 && n <= 20000 && e.sangradoOtro.trim() !== "" ? n : null;
}

/** «Usé todo lo pedido»: palomeado y con la cantidad pedida. */
export const todoLoPedido = (e: EstadoCierre) =>
  e.material.length > 0 && e.material.every((m) => m.usado && m.cantidad === m.pedido);

/**
 * Si no fue la planeada, el complemento de lo que se hizo es obligatorio (1136: es lo que se ve);
 * con «sí, fue la planeada» no se vuelve a capturar nada.
 */
export function errorComplementoRealizada(e: EstadoCierre): string | null {
  if (e.planeada !== false || !e.realizadaCie9) return null;
  return errorComplemento("cie9", e.realizadaCie9.texto, [e.realizadaCie9.descripcion]);
}

/**
 * «Salió como se planeó» (maqueta de celular aprobada por Ángel, 23-dic): un toque contesta lo normal
 * (se operó, la planeada, sin complicaciones y todo el material pedido). El sangrado y el tipo de
 * herida NUNCA se llenan («Limpia» de fábrica está descartado), ni quién operó ni a dónde va: lo que
 * no esté se sigue pidiendo. Lo ya contestado a mano de esas cosas se respeta.
 */
export function conLoPlaneado(e: EstadoCierre): EstadoCierre {
  return {
    ...e,
    realizada: true,
    planeada: true,
    realizadaCie9: null,
    complicaciones: false,
    complicacionesTexto: "",
    material: e.material.map((m) => ({ ...m, usado: true, cantidad: m.pedido })),
  };
}

/** ¿Lo contestado es justo «como se planeó»? (Deja de serlo si algo se cambia.) */
export const salioComoSePlaneo = (e: EstadoCierre): boolean =>
  e.realizada === true &&
  e.planeada === true &&
  e.complicaciones === false &&
  (e.material.length === 0 || todoLoPedido(e));

/** Lo que falta para guardar, en el orden del formulario (texto llano). */
export function faltan(e: EstadoCierre): string[] {
  if (e.realizada === null) return ["si se operó"];
  const f: string[] = [];
  if (e.realizada) {
    if (e.planeada === null || (e.planeada === false && !e.realizadaCie9))
      f.push("cirugía realizada");
    else if (e.planeada === false && errorComplementoRealizada(e))
      f.push("complemento de la cirugía realizada");
    if (e.complicaciones === null || (e.complicaciones && !e.complicacionesTexto.trim()))
      f.push("complicaciones");
    if (sangradoMl(e) === null) f.push("sangrado");
    if (e.salida <= e.entrada) f.push("horas");
    if (!e.cirujanoId) f.push("quién operó");
    if (e.herida === null) f.push("tipo de herida");
    if (e.material.length && !e.material.some((m) => m.usado && m.cantidad > 0))
      f.push("material usado");
    if (e.internado) {
      const s = faltaSale(e);
      if (s) f.push(s);
    }
    if (e.pideDestino) {
      if (!e.destino) f.push("a dónde va");
      else if (e.destino === "defuncion" && !defuncionEn(e)) f.push("hora de la defunción");
    }
  } else {
    if (!e.tipo) f.push("suspendida o cancelada");
    else if (!e.causa || !causasDe(e.tipo).includes(e.causa)) f.push("la causa");
  }
  return f;
}

/** El título de la pregunta de la cirugía planeada (el mismo en «Falta:»). */
export const PREGUNTA_PLANEADA = "¿Se hizo la cirugía planeada?";
/** El título de la búsqueda de lo que se hizo, cuando no fue la planeada. */
export const PREGUNTA_CUAL_SE_HIZO = "¿Cuál se hizo?";

/**
 * Cómo se lee en «Falta:» cada cosa de `faltan`: el nombre de su pregunta tal como está en la
 * pantalla (Ángel, 18-dic: «cirugía realizada» no decía qué pregunta faltaba).
 */
export function nombreDeLoQueFalta(
  k: string,
  e: Partial<Pick<EstadoCierre, "planeada" | "tipo" | "grupo">> = {},
): string {
  switch (k) {
    case "si se operó":
      return "¿Se operó?";
    case "cirugía realizada":
      return e.planeada === false ? PREGUNTA_CUAL_SE_HIZO : PREGUNTA_PLANEADA;
    case "complemento de la cirugía realizada":
      return `${PREGUNTA_CUAL_SE_HIZO} (complemento)`;
    case "complicaciones":
      return "Complicaciones";
    case "sangrado":
      return "Sangrado";
    case "horas":
      return "Entrada y salida de quirófano";
    case "quién operó":
      return "Quién operó";
    case "tipo de herida":
      return "Tipo de herida";
    case "material usado":
      return "Material usado";
    case "cómo sale":
      return "¿Cómo sale?";
    case "por qué sigue en evolución":
      return "¿Por qué sigue en evolución?";
    case "a dónde va":
      return "¿A dónde va?";
    case "hora de la defunción":
      return "Hora de la defunción";
    case "suspendida o cancelada":
      return "¿Qué pasó?";
    case "la causa":
      return e.tipo === "suspendida" && !e.grupo ? "Causa" : "Motivo";
    default:
      return k;
  }
}

/** La pregunta de la pantalla (`data-pregunta`) donde se contesta cada cosa de `faltan`. */
export function preguntaDe(k: string, e: Pick<EstadoCierre, "tipo" | "grupo">): string {
  switch (k) {
    case "si se operó":
      return "realizada";
    case "cirugía realizada":
    case "complemento de la cirugía realizada":
      return "planeada";
    case "quién operó":
      return "cirujano";
    case "tipo de herida":
      return "herida";
    case "material usado":
      return "material";
    case "cómo sale":
      return "sale";
    case "por qué sigue en evolución":
      return "razon";
    case "a dónde va":
    case "hora de la defunción":
      return "destino";
    case "suspendida o cancelada":
      return "tipo";
    case "la causa":
      return e.tipo === "suspendida" && !e.grupo ? "grupo" : "causa";
    default:
      return k;
  }
}

/** Lo mismo en corto, para el botón del teléfono: «Falta: sangrado y tipo de herida». */
export function faltanEnCorto(e: EstadoCierre): string[] {
  return faltan(e).map((k) => {
    switch (k) {
      case "cirugía realizada":
        return e.planeada === false ? "cuál se hizo" : "si se hizo la planeada";
      case "complemento de la cirugía realizada":
        return "complemento de la cirugía";
      case "horas":
        return "horas de entrada y salida";
      case "suspendida o cancelada":
        return "qué pasó";
      default:
        return k;
    }
  });
}

/** Entre pregunta y pregunta; el espacio duro evita que un renglón empiece con «·». */
const SEPARADOR_FALTA = "\u00a0· ";

/** El texto de «Falta:» del pie: las preguntas que faltan, con su nombre en pantalla. */
export function textoFalta(e: EstadoCierre): string {
  return `Falta: ${faltan(e)
    .map((k) => nombreDeLoQueFalta(k, e))
    .join(SEPARADOR_FALTA)}`;
}

/**
 * Un procedimiento o diagnóstico con su código: «79.32 · RAFI de radio distal derecho». El texto es
 * el complemento o, en una cirugía vieja sin él, el nombre oficial del código (la base ya da uno u
 * otro, 1136). Sin código, solo el texto; sin texto, solo el código.
 */
export function conCodigo(codigo: string | null | undefined, texto: string | null | undefined) {
  return [codigo?.trim(), texto?.trim()].filter(Boolean).join(" · ");
}

/** «¿Cómo sale?» del internado: lo mismo en el cierre y en una cirugía ya cerrada sin salida. */
export interface ComoSale {
  sale: SaleOperado | null;
  razon: RazonEvolucion | null;
  razonTexto: string;
}

/** Lo que falta de «¿Cómo sale?», o null. */
export function faltaSale(x: ComoSale): "cómo sale" | "por qué sigue en evolución" | null {
  if (x.sale === null) return "cómo sale";
  if (
    x.sale === "en_evolucion" &&
    (x.razon === null || (x.razon === "peticion_base" && !x.razonTexto.trim()))
  )
    return "por qué sigue en evolución";
  return null;
}

/**
 * El motivo que se guarda en la salida del operado (`app.fn_salida_operado`), con los mismos textos
 * que guarda el cierre (0964) y que Piso ya usa. Alta y prealta no llevan motivo.
 */
export function motivoDeSalida(x: ComoSale, complicacion: string | null = null): string | null {
  if (x.sale !== "en_evolucion") return null;
  const c = complicacion?.trim();
  switch (x.razon) {
    case "complicacion":
      return `Complicación posquirúrgica${c ? `: ${c}` : ""}`.slice(0, 300);
    case "se_agravo":
      return "Se agravó";
    case "otro_servicio":
      return "A cargo de otro servicio";
    case "traslado":
      return "Espera de traslado a otra unidad";
    case "peticion_base":
      return `Por petición del médico de base: ${x.razonTexto.trim().slice(0, 250)}`;
    default:
      return null;
  }
}

/**
 * El instante de la defunción: la primera vez que el reloj de la unidad marca esa hora desde que
 * entró a quirófano (cruza la medianoche solo). Null si la hora no está completa.
 */
export function defuncionEn(
  e: Pick<EstadoCierre, "horaDefuncion" | "entrada" | "zona">,
): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(e.horaDefuncion);
  if (!m) return null;
  const [h, min] = new Intl.DateTimeFormat("en-GB", {
    timeZone: e.zona,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(e.entrada))
    .split(":")
    .map(Number);
  const despues = (Number(m[1]) * 60 + Number(m[2]) - (h * 60 + min) + 1440) % 1440;
  // La misma hora en que entró no puede quedar antes de la entrada por sus segundos.
  return Math.max(e.entrada, (Math.floor(e.entrada / 60_000) + despues) * 60_000);
}

/** Lo que recibe `app.fn_cerrar_cirugia` en `p_datos`. */
export function datosCierre(e: EstadoCierre) {
  return {
    fue_la_planeada: e.planeada === true,
    procedimiento_cie9: e.planeada === false ? (e.realizadaCie9?.codigo ?? null) : null,
    procedimiento_texto: e.planeada === false ? (e.realizadaCie9?.texto ?? null) : null,
    complicaciones: e.complicaciones === true,
    complicaciones_texto: e.complicaciones ? e.complicacionesTexto.trim() : null,
    sangrado_ml: sangradoMl(e),
    entrada: new Date(e.entrada).toISOString(),
    salida: new Date(e.salida).toISOString(),
    cirujano_id: e.cirujanoId,
    mayor: e.mayor,
    herida: e.herida,
    material: e.material
      .filter((m) => m.usado && m.cantidad > 0)
      .map((m) => ({
        clave: m.clave,
        descripcion: m.descripcion,
        cantidad: m.cantidad,
        de_solicitud: true,
      })),
    ...(e.internado
      ? {
          sale: e.sale,
          razon: e.sale === "en_evolucion" ? e.razon : null,
          razon_texto:
            e.sale === "en_evolucion" && e.razon === "peticion_base" ? e.razonTexto.trim() : null,
        }
      : {}),
    ...(e.pideDestino ? datosDestino(e) : {}),
  };
}

function datosDestino(e: EstadoCierre) {
  const defuncion = e.destino === "defuncion" ? defuncionEn(e) : null;
  return {
    destino: e.destino,
    como: e.destino === "interna" ? e.como : null,
    defuncion_en: defuncion === null ? null : new Date(defuncion).toISOString(),
  };
}

/** Cómo quedó el ingreso del operado de consulta externa (`cirugias.ingreso_resultado`, 1261). */
export type ResultadoIngreso =
  | "creado"
  | "ligado"
  | "retirado"
  | "otro_servicio"
  | "ya_internado"
  | "egreso_posterior"
  | "falta_complemento"
  | "falta_dato"
  | "error";

/** Los que dejan «Falta ingresarlo» a la vista (el resto no es un error). */
export const SIN_INGRESAR: readonly ResultadoIngreso[] = [
  "falta_complemento",
  "falta_dato",
  "error",
];

/** Por qué «Falta ingresarlo», en llano. */
export const FALTA_INGRESAR: Partial<Record<ResultadoIngreso, string>> = {
  falta_complemento: "Escribe el complemento de su diagnóstico para que entre a la bitácora.",
  falta_dato: "Su solicitud no tiene código de diagnóstico. Ingrésalo desde Piso.",
  error: "La cirugía quedó cerrada, pero no se pudo crear su ingreso.",
};

/** Sin ingreso aquí, y no es un error: qué pasó. */
export const SIN_INGRESO: Partial<Record<ResultadoIngreso, string>> = {
  otro_servicio: "Está internado en otro servicio. No se creó otro ingreso aquí.",
  ya_internado: "Ya tiene otro internamiento aquí. No se creó uno nuevo.",
  egreso_posterior: "Piso ya lo había ingresado y egresado después de esta cirugía.",
};

/** Lo que recibe `app.fn_suspender`. La nota va como «lo que falta» en la suspendida. */
export function datosNoRealizada(e: EstadoCierre) {
  const nota = e.nota.trim() || null;
  return {
    tipo: e.tipo,
    causa: e.causa,
    detalle: e.tipo === "cancelada" ? nota : null,
    queFalta: e.tipo === "suspendida" ? nota : null,
  };
}
