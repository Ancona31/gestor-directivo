/**
 * La lista de pendientes del servicio (p3, 0976): UNA lista para el jefe, el médico de base y los
 * residentes, salida de una sola lectura (`app.pendientes_del_servicio()`). Entra todo lo abierto de
 * los internados (a mano, por regla, por cadena, de Quirófano) y lo cerrado en la guardia en curso
 * (se queda palomeado con quién y a qué hora). Lo que cambia por rol son las acciones, no lo que se
 * ve. Filtros de un toque: Todos, Míos (asignados a mí o de mis pacientes) y Prioritarios. Cada
 * renglón dice qué guardia lo dejó. Puro: los instantes entran como ISO y la zona la manda la base
 * (la de la unidad). «Hoy» es el día de guardia de la unidad (corte de las 07:00).
 *
 * Nació como «Pendientes de hoy» (0575, docs/especificacion/origen/pendientes-de-hoy.md): la hoja del
 * jefe sigue siendo esta lista, en pantalla y en papel.
 */
import { FRECUENCIAS, type FrecuenciaSerie } from "./pendientes-recurrentes";
import { esperaQueLlegue } from "@/lib/dominio/censo/material";
import {
  enEsperaDelHilo,
  ETIQUETA_DECISION,
  faltaDelPrimerTiempo,
  detalleSolicitud,
  lineaDelHilo,
  lineaProgramar,
  nombreCorto,
  pasoDe,
  sePalomea,
  textoSinQuien,
  type DecisionPendiente,
  type EstadoPendiente,
  type FaltaIngreso,
  type LugarEspera,
  type NodoHilo,
  type OrigenPendiente,
  type ProgramarCirugia,
  type HojaRegresada,
  type SolicitudPendiente,
  type TiempoPendiente,
  type TipoPendiente,
  abreviaturaEspera,
} from "@/lib/dominio/censo";
import { paredEnZona } from "@/lib/dominio/fechas";

// ── Lectura de la base ─────────────────────────────────────────────────────────
export interface PersonaDeHoy {
  id: string;
  nombre: string;
  tipo: "jefe" | "medico_base" | "residente" | null;
  grado: string | null;
}

export interface PedidoDeHoy {
  /** El pendiente que se pidió (renglón original, a mano). */
  pedidoId: string;
  /** Su renglón vigente: el mismo, o el reabierto por «Deshacer». Es el que se completa. */
  id: string;
  estanciaId: string;
  tipo: TipoPendiente;
  descripcion: string | null;
  pedidoEn: string;
  pedidoPor: PersonaDeHoy | null;
  delJefe: boolean;
  estado: EstadoPendiente;
  decision: DecisionPendiente | null;
  cerradoEn: string | null;
  cerradoPor: PersonaDeHoy | null;
  nota: string | null;
  /** «Deshacer» lo reabrió (el vigente es otro renglón). */
  reabierto: boolean;
  /**
   * Primer tiempo cumplido de un pendiente de solicitud (impresa o entregada). En lo abierto, solo la
   * que espera respuesta, como en la tarjeta: la ya contestada (un «no apto») es historia (1303).
   */
  solicitud: SolicitudPendiente | null;
  /** Día de guardia en que se pidió, como lo calculó la base (AAAA-MM-DD). */
  dia: string | null;
  /** Vuelta de un pendiente que se repite (0599): su frecuencia. */
  serie?: { frecuencia: FrecuenciaSerie; numero: number | null } | null;
  /** Lo que se registró al cerrarlo (0630, t1; crudo): valores, valoración, fotos. */
  resultado?: unknown;
  /** Cuántas fotos vivas tiene, también las de antes de un «Deshacer» (1386). */
  fotos?: number;
  /** Cómo nació (0976): a mano, por regla (automático) o por cadena. */
  origen?: OrigenPendiente;
  /** Prioridad del jefe vigente (0380). */
  prioritario?: boolean;
  /** A quién está asignado ahora (jefe o médico de base lo asignan). */
  asignadoA?: PersonaDeHoy | null;
  /** La guardia que lo dejó (0973): su día y, si hay guardias configuradas, su nombre. */
  guardia?: GuardiaDeHoy | null;
  /** Lo propio del pendiente (1303: completo): su nombre si se escribió, sus paquetes, su servicio… */
  datos?: Record<string, unknown> | null;
  /** Su lugar en una valoración viva (0462), el mismo de la tarjeta; lo junta `conLoDelCenso`. */
  hilo?: NodoHilo | null;
  /** «Programar cirugía»: si está listo o qué falta, con sus avisos; del censo, como la tarjeta. */
  programar?: { estado: ProgramarCirugia; avisos: readonly string[] } | null;
}

/** Un ingreso «Por completar» (lado, tratante…): no es un pendiente; va aparte y sin casilla. */
export interface IngresoEnLista {
  estanciaId: string;
  nombre: string;
  /** «Cama 301», «Espera cama · Recuperación». */
  lugar: string;
  tratanteId: string | null;
  faltan: readonly FaltaIngreso[];
}

/** Lo que la lista toma del censo para decir lo mismo que la tarjeta, por pendiente. */
export interface LoDelCenso {
  porCompletar: readonly IngresoEnLista[];
  hilos: ReadonlyMap<string, NodoHilo>;
  programar: ReadonlyMap<string, NonNullable<PedidoDeHoy["programar"]>>;
}

export interface GuardiaDeHoy {
  /** Día de guardia (AAAA-MM-DD). */
  dia: string | null;
  /** «A», «B»… (null sin guardias configuradas). */
  nombre: string | null;
}

export interface PacienteDeHoy {
  estanciaId: string;
  nombre: string;
  cama: string | null;
  espera: { lugar: LugarEspera; detalle: string | null } | null;
  tratanteId: string | null;
  grave: boolean;
  egresado: boolean;
}

export interface LecturaPendientesDeHoy {
  /** Día de guardia de hoy en la unidad (AAAA-MM-DD). */
  fecha: string;
  generadoEn: string;
  zona: string | null;
  yo: string | null;
  servicio: { id: string; nombre: string } | null;
  /** La guardia en turno (0976). */
  guardia?: GuardiaDeHoy | null;
  pacientes: PacienteDeHoy[];
  pedidos: PedidoDeHoy[];
  /** Los ingresos por completar del servicio (del censo). */
  porCompletar?: readonly IngresoEnLista[];
}

export const LECTURA_PENDIENTES_DE_HOY_VACIA: LecturaPendientesDeHoy = {
  fecha: "",
  generadoEn: "",
  zona: null,
  yo: null,
  servicio: null,
  guardia: null,
  pacientes: [],
  pedidos: [],
};

type Crudo = Record<string, unknown>;
const texto = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const lista = (x: unknown): Crudo[] =>
  Array.isArray(x) ? x.filter((y): y is Crudo => !!y && typeof y === "object") : [];
const objeto = (x: unknown): Crudo | null =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Crudo) : null;

const ESTADOS: readonly EstadoPendiente[] = ["abierto", "resuelto", "cancelado"];
const DECISIONES: readonly DecisionPendiente[] = [
  "hecho",
  "no_aplica",
  "consulta_externa",
  "anulado",
];
const LUGARES: readonly LugarEspera[] = ["urgencias", "recuperacion", "otro"];
const ORIGENES: readonly OrigenPendiente[] = ["manual", "regla", "cadena"];

function guardiaDe(x: unknown): GuardiaDeHoy | null {
  const o = objeto(x);
  if (!o) return null;
  const dia = texto(o.dia);
  const nombre = texto(o.nombre);
  return dia || nombre ? { dia, nombre } : null;
}

function persona(x: unknown): PersonaDeHoy | null {
  const o = objeto(x);
  const id = texto(o?.id);
  const nombre = texto(o?.nombre);
  if (!o || !id || !nombre) return null;
  const tipo =
    o.tipo === "jefe" || o.tipo === "medico_base" || o.tipo === "residente" ? o.tipo : null;
  return { id, nombre, tipo, grado: texto(o.grado) };
}

function solicitud(x: unknown): SolicitudPendiente | null {
  const o = objeto(x);
  const desde = texto(o?.desde);
  if (!o || !desde || (o.modo !== "impresa" && o.modo !== "sin_imprimir")) return null;
  const por = persona(o.por);
  return {
    modo: o.modo,
    folio: typeof o.folio === "number" ? o.folio : null,
    formato: null,
    formatoEmitidoId: null,
    desde,
    por: por ? { id: por.id, nombre: por.nombre, grado: por.grado } : null,
  };
}

/** El jsonb de `app.pendientes_del_servicio()` tal como llega; lo mal formado se descarta. Nunca falla. */
export function leerPendientesDeHoy(crudo: unknown): LecturaPendientesDeHoy {
  const c = objeto(crudo);
  if (!c) return LECTURA_PENDIENTES_DE_HOY_VACIA;
  const s = objeto(c.servicio);
  return {
    fecha: texto(c.fecha) ?? "",
    generadoEn: texto(c.generado_en) ?? "",
    zona: texto(c.zona),
    yo: texto(c.yo),
    servicio:
      s && texto(s.id) && texto(s.nombre)
        ? { id: s.id as string, nombre: s.nombre as string }
        : null,
    guardia: guardiaDe(c.guardia),
    pacientes: lista(c.pacientes).flatMap((p) => {
      const id = texto(p.estancia_id);
      if (!id) return [];
      const e = objeto(p.espera);
      const lugar = LUGARES.find((l) => l === e?.lugar);
      return [
        {
          estanciaId: id,
          nombre: texto(p.nombre) ?? "Paciente",
          cama: texto(p.cama),
          espera: e ? { lugar: lugar ?? "otro", detalle: texto(e.detalle) } : null,
          tratanteId: texto(p.tratante_id),
          grave: p.grave === true,
          egresado: p.egresado === true,
        },
      ];
    }),
    pedidos: lista(c.pedidos).flatMap((p) => {
      const pedidoId = texto(p.pedido_id);
      const id = texto(p.id);
      const estanciaId = texto(p.estancia_id);
      const tipo = texto(p.tipo) as TipoPendiente | null;
      const pedidoEn = texto(p.pedido_en);
      const estado = ESTADOS.find((x) => x === p.estado);
      if (!pedidoId || !id || !estanciaId || !tipo || !pedidoEn || !estado) return [];
      return [
        {
          pedidoId,
          id,
          estanciaId,
          tipo,
          descripcion: texto(p.descripcion),
          pedidoEn,
          pedidoPor: persona(p.pedido_por),
          delJefe: p.del_jefe === true,
          estado,
          decision: DECISIONES.find((x) => x === p.decision) ?? null,
          cerradoEn: texto(p.cerrado_en),
          cerradoPor: persona(p.cerrado_por),
          nota: texto(p.nota),
          reabierto: p.reabierto === true,
          solicitud:
            estado === "abierto" && p.solicitud_contestada === true ? null : solicitud(p.solicitud),
          dia: texto(p.dia),
          serie: serieDe(p.serie),
          ...(p.resultado !== undefined && p.resultado !== null ? { resultado: p.resultado } : {}),
          fotos: typeof p.fotos === "number" ? p.fotos : 0,
          origen: ORIGENES.find((x) => x === p.origen) ?? "manual",
          prioritario: p.prioritario === true,
          asignadoA: persona(p.asignado_a),
          guardia: guardiaDe(p.guardia),
          datos: objeto(p.datos),
        },
      ];
    }),
  };
}

/**
 * Junta a cada pendiente abierto su hilo y, a «Programar cirugía», qué le falta; y los ingresos por
 * completar.
 */
export function conLoDelCenso(
  l: LecturaPendientesDeHoy,
  { hilos, programar, porCompletar }: LoDelCenso,
): LecturaPendientesDeHoy {
  return {
    ...l,
    porCompletar,
    pedidos: l.pedidos.map((p) => {
      if (p.estado !== "abierto") return p;
      const hilo = hilos.get(p.id);
      const cirugia = programar.get(p.id);
      return hilo || cirugia
        ? { ...p, ...(hilo ? { hilo } : {}), ...(cirugia ? { programar: cirugia } : {}) }
        : p;
    }),
  };
}

function serieDe(x: unknown): PedidoDeHoy["serie"] {
  if (!x || typeof x !== "object") return null;
  const o = x as { frecuencia?: unknown; numero?: unknown };
  const f = FRECUENCIAS.find((v) => v === o.frecuencia);
  return f ? { frecuencia: f, numero: typeof o.numero === "number" ? o.numero : null } : null;
}

// ── El día ─────────────────────────────────────────────────────────────────────
/** Hora del corte del día de guardia (la misma de la base: app.fecha_local(instante − 7 h)). */
export const HORA_CORTE_GUARDIA = 7;

/**
 * Día de guardia (AAAA-MM-DD) de un instante en la zona de la unidad: de las 07:00 de un día a las
 * 06:59 del siguiente. 23:55 y 00:05 son del mismo día; 06:55 todavía es del anterior.
 */
export function diaDeGuardia(instante: string | Date, zona: string | null | undefined): string {
  const t = typeof instante === "string" ? Date.parse(instante) : instante.getTime();
  return paredEnZona(new Date(t - HORA_CORTE_GUARDIA * 3_600_000), zona).slice(0, 10);
}

/** El día anterior de una fecha AAAA-MM-DD. */
export function diaAnterior(fecha: string): string {
  return new Date(Date.parse(`${fecha}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «Jueves 4 dic» de una fecha AAAA-MM-DD (el día de guardia, sin depender de zonas). */
export function diaLargo(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`;
}

/** «09:40» con la hora de pared de la unidad. */
export function horaEnZona(iso: string, zona: string | null | undefined): string {
  return paredEnZona(new Date(iso), zona).slice(11, 16);
}

// ── Cada renglón ───────────────────────────────────────────────────────────────
export type Situacion = "pendiente" | "hecho" | "no_aplica" | "anulado";

export function situacionDe(p: Pick<PedidoDeHoy, "estado" | "decision">): Situacion {
  if (p.estado === "abierto") return "pendiente";
  if (p.decision === "anulado") return "anulado";
  if (p.estado === "cancelado") return "no_aplica";
  return "hecho";
}

/** «R2 Tun», «Dra. Cámara»: corto, con su grado si es residente. */
export function quienCorto(p: PersonaDeHoy | null): string | null {
  if (!p) return null;
  const corto = nombreCorto(p.nombre);
  return p.grado ? `${p.grado} ${corto}` : corto;
}

/**
 * El texto del pendiente, el MISMO de la tarjeta (`textoSinQuien`; Ángel, 24 dic: «que digan lo
 * mismo»): lo abierto, según su tiempo y su fase; lo cerrado, con su nombre. Quién lo pidió y a quién
 * se asignó van en su renglón. Aquí no se escriben textos de pendientes: si uno cambia, cambia allá.
 */
export function textoPedido(
  p: Pick<PedidoDeHoy, "tipo" | "descripcion"> &
    Partial<Pick<PedidoDeHoy, "estado" | "solicitud" | "resultado" | "datos" | "hilo">>,
): string {
  const abierto = p.estado === "abierto";
  return textoSinQuien({
    tipo: p.tipo,
    descripcion: p.descripcion,
    datos: p.datos,
    resultado: p.resultado,
    solicitud: abierto ? p.solicitud : null,
    hilo: abierto ? p.hilo : null,
  });
}

/**
 * En qué va un pendiente abierto, debajo de su texto y como en la tarjeta: por pedir, por recabar, en
 * espera (la valoración que aguarda lo que le pidieron o una decisión: qué dijo el valorador y quién lo
 * tiene) o, en «Programar cirugía», si está listo o qué falta. null si no hay nada que decir o ya se
 * cerró. `ahora`: la hora de la lectura.
 */
export function tiempoDelPedido(
  p: Pick<PedidoDeHoy, "tipo" | "estado" | "solicitud"> &
    Partial<Pick<PedidoDeHoy, "pedidoEn" | "hilo" | "programar">> & {
      hojaRegresada?: HojaRegresada | null;
    },
  zona: string | null | undefined,
  ahora: string | Date = new Date(),
): { paso: TiempoPendiente | "espera" | "programar"; texto: string } | null {
  if (p.estado !== "abierto") return null;
  if (p.programar)
    return {
      paso: "programar",
      texto: lineaProgramar(p.programar.estado, ahora, p.programar.avisos),
    };
  if (enEsperaDelHilo(p.hilo))
    return { paso: "espera", texto: lineaDelHilo(p.hilo, ahora) ?? "En espera" };
  const paso = pasoDe(p);
  if (!paso) return null;
  if (paso === "pedir")
    return { paso, texto: lineaDelHilo(p.hilo, ahora) ?? faltaDelPrimerTiempo(p) };
  // «¿Ya se tomaron?» de antes de 0401: ya se pidió, sin solicitud registrada.
  if (!p.solicitud)
    return {
      paso,
      texto: ["Pedido", p.pedidoEn ? horaEnZona(p.pedidoEn, zona) : null, "falta recabar"]
        .filter(Boolean)
        .join(" · "),
    };
  return {
    paso,
    texto: `${detalleSolicitud(p.solicitud, p.tipo)} · ${horaEnZona(p.solicitud.desde, zona)} · ${
      esperaQueLlegue(p) ? "falta confirmar que llegó" : "falta recabar"
    }`,
  };
}

/** «Hecho · R2 Tun · 09:40», «Ya no aplica · Dra. Cámara · 10:02», «Anulado · …». */
export function textoCierre(
  p: Pick<PedidoDeHoy, "estado" | "decision" | "cerradoEn" | "cerradoPor">,
  zona: string | null | undefined,
  fecha?: string,
): string | null {
  if (p.estado === "abierto") return null;
  const que =
    situacionDe(p) === "hecho"
      ? p.decision && p.decision !== "hecho"
        ? ETIQUETA_DECISION[p.decision]
        : "Hecho"
      : ETIQUETA_DECISION[situacionDe(p) === "anulado" ? "anulado" : "no_aplica"];
  const cuando = p.cerradoEn
    ? fecha && diaDeGuardia(p.cerradoEn, zona) !== fecha
      ? `${paredEnZona(new Date(p.cerradoEn), zona).slice(8, 10)}/${paredEnZona(new Date(p.cerradoEn), zona).slice(5, 7)} ${horaEnZona(p.cerradoEn, zona)}`
      : horaEnZona(p.cerradoEn, zona)
    : null;
  return [que, quienCorto(p.cerradoPor), cuando].filter(Boolean).join(" · ");
}

/** Lo que dura «Deshacer» (el mismo límite lo pone la base). */
export const PARA_DESHACER_MS = 10 * 60_000;

/**
 * Cuánto queda para deshacer un hecho de la lista (1386): solo lo que marcó quien mira y que se palomea o se captura
 * aquí. Lo que se cumple en su pantalla (programar, elegir material, las preguntas del ingreso) se corrige ahí.
 * Decide la base (app.fn_deshacer_hecho); esto solo dice si se ofrece. null: no se ofrece.
 */
export function quedaParaDeshacer(
  p: PedidoDeHoy,
  yo: string | null | undefined,
  ahora: string | undefined,
): number | null {
  if (situacionDe(p) !== "hecho" || !p.cerradoEn || !yo || p.cerradoPor?.id !== yo) return null;
  if (p.decision && p.decision !== "hecho") return null;
  if (!sePalomea(p) || p.tipo === "en_condiciones" || p.tipo === "material_osteosintesis")
    return null;
  const queda = PARA_DESHACER_MS - (Date.parse(ahora ?? "") - Date.parse(p.cerradoEn));
  return queda > 0 ? queda : null;
}

/** «Pidió Dra. Cámara · 08:12» (o «Pidió el jefe»). */
export function textoQuienPidio(
  p: Pick<PedidoDeHoy, "pedidoPor" | "pedidoEn" | "origen">,
  zona: string | null | undefined,
): string {
  const quien = quienCorto(p.pedidoPor);
  const como = quien
    ? `Pidió ${quien}`
    : p.origen && p.origen !== "manual"
      ? "Automático"
      : "Pedido";
  return [como, horaEnZona(p.pedidoEn, zona)].join(" · ");
}

const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

/**
 * Qué guardia lo dejó, corto para el renglón: «Guardia A» (la de hoy), «Guardia B · lun 14» (otro
 * día) y, sin guardias configuradas, «Esta guardia» o «Guardia del lun 14».
 */
export function textoGuardia(
  g: GuardiaDeHoy | null | undefined,
  hoy: string | null | undefined,
): string | null {
  if (!g || (!g.dia && !g.nombre)) return null;
  const d = g.dia ? new Date(`${g.dia}T12:00:00Z`) : null;
  const dia =
    d && !Number.isNaN(d.getTime()) ? `${DIAS_CORTOS[d.getUTCDay()]} ${d.getUTCDate()}` : null;
  const deHoy = !!g.dia && g.dia === hoy;
  if (g.nombre) return deHoy || !dia ? `Guardia ${g.nombre}` : `Guardia ${g.nombre} · ${dia}`;
  if (deHoy) return "Esta guardia";
  return dia ? `Guardia del ${dia}` : null;
}

/** Cama, lugar de espera («Urg.») o «Sin cama»; «Egresó» si ya se fue. */
export function lugarDelPaciente(p: Pick<PacienteDeHoy, "cama" | "espera" | "egresado">): string {
  if (p.egresado) return "Egresó";
  if (p.cama) return p.cama;
  if (p.espera) return abreviaturaEspera(p.espera);
  return "Sin cama";
}

// ── La lista armada ────────────────────────────────────────────────────────────
/** Filtros de un toque (p3): todo el servicio, lo mío y lo prioritario. */
export type FiltroDeHoy = "todos" | "mios" | "prioritarios";
export const FILTROS_DE_LISTA: readonly { valor: FiltroDeHoy; etiqueta: string }[] = [
  { valor: "todos", etiqueta: "Todos" },
  { valor: "mios", etiqueta: "Míos" },
  { valor: "prioritarios", etiqueta: "Prioritarios" },
];

export interface GrupoDeHoy {
  paciente: PacienteDeHoy;
  /** Lo no hecho arriba (en el orden en que nació); luego lo hecho; al final lo cancelado. */
  pedidos: PedidoDeHoy[];
  pendientes: number;
}

export interface PendientesDeHoy {
  fecha: string;
  zona: string | null;
  /** Hora de la lectura (para «desde hace…»). */
  generadoEn: string;
  /** Ingresos por completar que deja ver el filtro: aparte, no cuentan entre los pendientes. */
  porCompletar: readonly IngresoEnLista[];
  /** Por paciente: primero los que tienen algo sin hacer; cada parte, por cama. */
  grupos: GrupoDeHoy[];
  cuentas: { faltan: number; hechos: number; cancelados: number };
  /** Cuántos renglones abiertos tiene cada filtro (para decirlo en el control). */
  porFiltro: Record<FiltroDeHoy, number>;
  /** Pacientes de quien mira (como tratante) con algo en la lista. */
  misPacientes: number;
}

const colador = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

/** Por cama; los que esperan cama y los sin cama al final; los egresados después de todos. */
export function compararPacientes(a: PacienteDeHoy, b: PacienteDeHoy): number {
  const rango = (p: PacienteDeHoy) => (p.egresado ? 3 : p.cama && !p.espera ? 0 : p.espera ? 1 : 2);
  return (
    rango(a) - rango(b) ||
    colador.compare(a.cama ?? "~", b.cama ?? "~") ||
    colador.compare(a.nombre, b.nombre) ||
    a.estanciaId.localeCompare(b.estanciaId)
  );
}

const ORDEN_SITUACION: Record<Situacion, number> = {
  pendiente: 0,
  hecho: 1,
  no_aplica: 2,
  anulado: 3,
};

export function compararPedidos(a: PedidoDeHoy, b: PedidoDeHoy): number {
  const sa = situacionDe(a);
  const sb = situacionDe(b);
  const cuando = (p: PedidoDeHoy, s: Situacion) =>
    Date.parse(s === "pendiente" ? p.pedidoEn : (p.cerradoEn ?? p.pedidoEn));
  return (
    ORDEN_SITUACION[sa] - ORDEN_SITUACION[sb] ||
    Number(!!b.prioritario) - Number(!!a.prioritario) ||
    cuando(a, sa) - cuando(b, sb) ||
    Date.parse(a.pedidoEn) - Date.parse(b.pedidoEn) ||
    a.pedidoId.localeCompare(b.pedidoId)
  );
}

function agrupar(pedidos: PedidoDeHoy[], pacientes: Map<string, PacienteDeHoy>): GrupoDeHoy[] {
  const porPaciente = new Map<string, PedidoDeHoy[]>();
  for (const p of pedidos)
    porPaciente.set(p.estanciaId, [...(porPaciente.get(p.estanciaId) ?? []), p]);
  return [...porPaciente.entries()]
    .map(([id, ps]) => ({
      paciente: pacientes.get(id) ?? {
        estanciaId: id,
        nombre: "Paciente",
        cama: null,
        espera: null,
        tratanteId: null,
        grave: false,
        egresado: false,
      },
      pedidos: [...ps].sort(compararPedidos),
      pendientes: ps.filter((p) => p.estado === "abierto").length,
    }))
    .sort(
      (a, b) =>
        Number(a.pendientes === 0) - Number(b.pendientes === 0) ||
        compararPacientes(a.paciente, b.paciente),
    );
}

/** Lo que se necesita de un pendiente abierto para contarlo. */
export interface AbiertoParaContar {
  estanciaId: string;
  /** Marca vigente del jefe (0380), como venga: sí o no, o el prioritario mismo. */
  prioritario?: unknown;
  delJefe?: boolean;
}

/** «Prioritario por terminar»: la única definición, la del filtro «Prioritarios» de esta lista. */
export const esPrioritarioPorTerminar = (
  p: Pick<AbiertoParaContar, "prioritario" | "delJefe">,
): boolean => !!p.prioritario || !!p.delJefe;

export interface CuentaDePendientes {
  /** Pacientes con algún pendiente abierto. */
  pacientes: number;
  /** Pendientes abiertos que deja ver el filtro «Prioritarios». */
  prioritarios: number;
}

/** Cuántos pacientes tienen pendientes y cuántos prioritarios faltan, de lo abierto. */
export function contarPendientes(abiertos: readonly AbiertoParaContar[]): CuentaDePendientes {
  return {
    pacientes: new Set(abiertos.map((p) => p.estanciaId)).size,
    prioritarios: abiertos.filter(esPrioritarioPorTerminar).length,
  };
}

/** ¿Pasa el filtro? «Míos»: asignado a quien mira o de un paciente suyo (tratante). */
export function pasaFiltro(
  p: PedidoDeHoy,
  filtro: FiltroDeHoy,
  yo: string | null | undefined,
  tratanteDe: (estanciaId: string) => string | null,
): boolean {
  if (filtro === "prioritarios") return esPrioritarioPorTerminar(p);
  if (filtro === "mios") return !!yo && (p.asignadoA?.id === yo || tratanteDe(p.estanciaId) === yo);
  return true;
}

/** ¿Va un ingreso por completar con este filtro? Con «Todos» y, los propios, con «Míos». */
export function porCompletarPasa(
  tratanteId: string | null | undefined,
  filtro: FiltroDeHoy,
  yo: string | null | undefined,
): boolean {
  return filtro === "todos" || (filtro === "mios" && !!yo && tratanteId === yo);
}

/**
 * La lista de la pantalla y del papel: la misma para todos los roles. Agrupa por paciente y aplica
 * el filtro de un toque; cuenta lo que deja ver cada filtro (solo lo abierto).
 */
export function armarPendientesDeHoy(
  lectura: LecturaPendientesDeHoy,
  o: { filtro?: FiltroDeHoy; yo?: string | null } = {},
): PendientesDeHoy {
  const { fecha, zona } = lectura;
  const yo = o.yo ?? lectura.yo;
  const pacientes = new Map(lectura.pacientes.map((p) => [p.estanciaId, p]));
  const tratanteDe = (id: string) => pacientes.get(id)?.tratanteId ?? null;
  const filtro = o.filtro ?? "todos";
  const abiertos = lectura.pedidos.filter((p) => p.estado === "abierto");
  const porFiltro = Object.fromEntries(
    FILTROS_DE_LISTA.map((f) => [
      f.valor,
      abiertos.filter((p) => pasaFiltro(p, f.valor, yo, tratanteDe)).length,
    ]),
  ) as Record<FiltroDeHoy, number>;
  const misPacientes = new Set(
    lectura.pedidos.filter((p) => !!yo && tratanteDe(p.estanciaId) === yo).map((p) => p.estanciaId),
  ).size;
  const vistos = lectura.pedidos.filter((p) => pasaFiltro(p, filtro, yo, tratanteDe));
  return {
    fecha,
    zona,
    generadoEn: lectura.generadoEn,
    porCompletar: (lectura.porCompletar ?? []).filter((x) =>
      porCompletarPasa(x.tratanteId, filtro, yo),
    ),
    grupos: agrupar(vistos, pacientes),
    cuentas: {
      faltan: vistos.filter((p) => p.estado === "abierto").length,
      hechos: vistos.filter((p) => situacionDe(p) === "hecho").length,
      cancelados: vistos.filter(
        (p) => situacionDe(p) === "no_aplica" || situacionDe(p) === "anulado",
      ).length,
    },
    porFiltro,
    misPacientes,
  };
}

/** Filtro con el que abre: el médico de base, en «Míos» si tiene algo suyo; los demás, todo. */
export function filtroInicialDeHoy(
  rol: "jefe" | "medico_base" | "residente" | null,
  pedido: string | null | undefined,
  mios: number,
): FiltroDeHoy {
  if (pedido === "todos" || pedido === "mios" || pedido === "prioritarios") return pedido;
  return rol === "medico_base" && mios > 0 ? "mios" : "todos";
}

/** «12 por hacer · 3 hechos en esta guardia»: la línea de arriba (y del papel). */
export function resumenDeHoy(c: PendientesDeHoy["cuentas"]): string {
  const partes = [
    c.faltan ? `${c.faltan} por hacer` : "nada por hacer",
    `${c.hechos} ${c.hechos === 1 ? "hecho" : "hechos"} en esta guardia`,
  ];
  if (c.cancelados)
    partes.push(`${c.cancelados} ${c.cancelados === 1 ? "cancelado" : "cancelados"}`);
  return partes.join(" · ");
}
