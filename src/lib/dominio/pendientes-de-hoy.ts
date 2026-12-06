/**
 * Pendientes de hoy (docs/especificacion/origen/pendientes-de-hoy.md): la hoja del jefe en Argus.
 * Lo pedido hoy, agrupado por paciente y cama, con quién lo pidió; lo hecho se queda palomeado
 * con quién y a qué hora; lo cancelado o anulado se distingue; y «Quedó de ayer» con lo de ayer
 * que sigue abierto. Puro: los instantes entran como ISO y la zona la manda la base (la de la
 * unidad). «Hoy» es el día de guardia de la unidad (corte de las 07:00), el mismo del pase de
 * visita y de «vistos hoy».
 *
 * La lectura sale de `app.pendientes_de_hoy()` (0575): reutilizable por quien ponga tiempo real
 * (basta volver a leer y volver a armar).
 */
import { FRECUENCIAS, type FrecuenciaSerie } from "./pendientes-recurrentes";
import {
  esDeSolicitud,
  ETIQUETA_DECISION,
  detalleSolicitud,
  nombreCorto,
  textoBasePendiente,
  type DecisionPendiente,
  type EstadoPendiente,
  type LugarEspera,
  type SolicitudPendiente,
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
  /** Primer tiempo cumplido de un pendiente de solicitud (impresa o entregada). */
  solicitud: SolicitudPendiente | null;
  /** Día de guardia en que se pidió, como lo calculó la base (AAAA-MM-DD). */
  dia: string | null;
  /** Vuelta de un pendiente que se repite (0599): su frecuencia. */
  serie?: { frecuencia: FrecuenciaSerie; numero: number | null } | null;
  /** Lo que se registró al cerrarlo (0630, t1; crudo): valores, valoración, fotos. */
  resultado?: unknown;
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
  pacientes: PacienteDeHoy[];
  pedidos: PedidoDeHoy[];
}

export const LECTURA_PENDIENTES_DE_HOY_VACIA: LecturaPendientesDeHoy = {
  fecha: "",
  generadoEn: "",
  zona: null,
  yo: null,
  servicio: null,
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

/** El jsonb de `app.pendientes_de_hoy()` tal como llega; lo mal formado se descarta. Nunca falla. */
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
          solicitud: solicitud(p.solicitud),
          dia: texto(p.dia),
          serie: serieDe(p.serie),
          ...(p.resultado !== undefined && p.resultado !== null ? { resultado: p.resultado } : {}),
        },
      ];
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

/** Lo que se pidió, con sus palabras (sin el texto del segundo tiempo: ese va aparte). */
export function textoPedido(p: Pick<PedidoDeHoy, "tipo" | "descripcion">): string {
  return textoBasePendiente({ tipo: p.tipo, descripcion: p.descripcion });
}

/**
 * En qué tiempo va un pendiente de dos tiempos (solicitud → recabar), en el mismo renglón: null si
 * no es de solicitud o ya se cerró.
 */
export function tiempoDelPedido(
  p: Pick<PedidoDeHoy, "tipo" | "estado" | "solicitud">,
  zona: string | null | undefined,
): { paso: "pedir" | "recabar"; texto: string } | null {
  if (p.estado !== "abierto" || !esDeSolicitud(p.tipo)) return null;
  if (!p.solicitud) return { paso: "pedir", texto: "Falta la solicitud" };
  return {
    paso: "recabar",
    texto: `${detalleSolicitud(p.solicitud)} · ${horaEnZona(p.solicitud.desde, zona)} · falta recabar`,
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

/** «Pidió Dra. Cámara · 08:12» (o «Pidió el jefe»). */
export function textoQuienPidio(
  p: Pick<PedidoDeHoy, "pedidoPor" | "pedidoEn">,
  zona: string | null | undefined,
): string {
  const quien = quienCorto(p.pedidoPor);
  return [quien ? `Pidió ${quien}` : "Pedido", horaEnZona(p.pedidoEn, zona)].join(" · ");
}

/** Cama, lugar de espera («Urg.») o «Sin cama»; «Egresó» si ya se fue. */
export function lugarDelPaciente(p: Pick<PacienteDeHoy, "cama" | "espera" | "egresado">): string {
  if (p.egresado) return "Egresó";
  if (p.cama) return p.cama;
  if (p.espera) return abreviaturaEspera(p.espera);
  return "Sin cama";
}

// ── La lista armada ────────────────────────────────────────────────────────────
export type FiltroDeHoy = "todos" | "mios";

export interface GrupoDeHoy {
  paciente: PacienteDeHoy;
  /** Lo no hecho arriba (en el orden en que se pidió); luego lo hecho; al final lo cancelado. */
  pedidos: PedidoDeHoy[];
  pendientes: number;
}

export interface PendientesDeHoy {
  fecha: string;
  zona: string | null;
  /** Lo pedido hoy, por paciente: primero los que tienen algo sin hacer; cada parte, por cama. */
  hoy: GrupoDeHoy[];
  /** Lo de ayer que sigue sin cumplirse, por paciente y cama. */
  quedoDeAyer: GrupoDeHoy[];
  cuentas: { pedidos: number; hechos: number; faltan: number; cancelados: number; deAyer: number };
  /** Pacientes de quien mira (como tratante) con algo en la lista: «Mis pacientes» solo si hay. */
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

/**
 * La lista de la pantalla y del papel. Separa lo de hoy y lo de ayer por el día de guardia en la
 * zona de la unidad (no por el reloj del aparato); de ayer solo lo abierto. «Mis pacientes» deja
 * los de quien mira como tratante (como en el censo y el pase).
 */
export function armarPendientesDeHoy(
  lectura: LecturaPendientesDeHoy,
  o: { filtro?: FiltroDeHoy; yo?: string | null } = {},
): PendientesDeHoy {
  const { fecha, zona } = lectura;
  const ayer = fecha ? diaAnterior(fecha) : "";
  const yo = o.yo ?? lectura.yo;
  const pacientes = new Map(lectura.pacientes.map((p) => [p.estanciaId, p]));
  const esMio = (p: PedidoDeHoy) => !!yo && pacientes.get(p.estanciaId)?.tratanteId === yo;
  const dia = (p: PedidoDeHoy) => diaDeGuardia(p.pedidoEn, zona);
  const delDia = lectura.pedidos.filter((p) => dia(p) === fecha);
  const deAyer = lectura.pedidos.filter((p) => dia(p) === ayer && p.estado === "abierto");
  const misPacientes = new Set([...delDia, ...deAyer].filter(esMio).map((p) => p.estanciaId)).size;
  const filtro = o.filtro === "mios" && misPacientes > 0 ? "mios" : "todos";
  const ver = (ps: PedidoDeHoy[]) => (filtro === "mios" ? ps.filter(esMio) : ps);
  const hoy = ver(delDia);
  const quedo = ver(deAyer);
  return {
    fecha,
    zona,
    hoy: agrupar(hoy, pacientes),
    quedoDeAyer: agrupar(quedo, pacientes),
    cuentas: {
      pedidos: hoy.length,
      hechos: hoy.filter((p) => situacionDe(p) === "hecho").length,
      faltan: hoy.filter((p) => p.estado === "abierto").length,
      cancelados: hoy.filter((p) => situacionDe(p) === "no_aplica" || situacionDe(p) === "anulado")
        .length,
      deAyer: quedo.length,
    },
    misPacientes,
  };
}

/** Filtro con el que abre: el médico de base, en «Mis pacientes» si tiene alguno (como el pase). */
export function filtroInicialDeHoy(
  rol: "jefe" | "medico_base" | "residente" | null,
  pedido: string | null | undefined,
  misPacientes: number,
): FiltroDeHoy {
  if (pedido === "todos") return "todos";
  if (pedido === "mios") return misPacientes > 0 ? "mios" : "todos";
  return rol === "medico_base" && misPacientes > 0 ? "mios" : "todos";
}

/** «4 pedidos · 3 hechos · faltan 1»: la línea de arriba (y del papel). */
export function resumenDeHoy(c: PendientesDeHoy["cuentas"]): string {
  const partes = [
    `${c.pedidos} ${c.pedidos === 1 ? "pedido" : "pedidos"}`,
    `${c.hechos} ${c.hechos === 1 ? "hecho" : "hechos"}`,
    c.faltan ? `${c.faltan === 1 ? "falta" : "faltan"} ${c.faltan}` : "nada por hacer",
  ];
  if (c.cancelados)
    partes.push(`${c.cancelados} ${c.cancelados === 1 ? "cancelado" : "cancelados"}`);
  return partes.join(" · ");
}
