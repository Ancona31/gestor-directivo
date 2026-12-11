/**
 * Formulario de cierre de una cirugía (quirofano-dia.md §3; maqueta `quirofano-dia-y-hojas.html`,
 * «Cierre por QR»). Puro: estado, lo que falta y lo que se manda a la base (`app.fn_cerrar_cirugia`
 * y `app.fn_suspender`, 0941). El mismo formulario sirve al QR y a «Cerrar a mano».
 *
 * Caso normal en 7 toques: Sí (se realizó) · Sí (la planeada) · No (complicaciones) · 200 ml · tipo
 * de herida · Usé todo lo pedido · Guardar. Horas, quién operó y cirugía mayor ya vienen puestos; el
 * tipo de herida NUNCA viene marcado (Ángel, 10-dic: «que el médico elija»).
 */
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
  realizadaCie9: { codigo: string; texto: string } | null;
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
}

const redondear = (ms: number) => Math.round(ms / 60_000 / PASO_MINUTOS) * PASO_MINUTOS * 60_000;

export function estadoInicial(d: InicioCierre): EstadoCierre {
  const ini = d.inicio ? Date.parse(d.inicio) : NaN;
  const fin = d.fin ? Date.parse(d.fin) : NaN;
  const salida = Number.isFinite(fin) ? fin : redondear(d.ahora);
  const entrada = Number.isFinite(ini) ? ini : salida - 2 * 60 * 60_000;
  return {
    realizada: null,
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

/** Lo que falta para guardar, en el orden del formulario (texto llano). */
export function faltan(e: EstadoCierre): string[] {
  if (e.realizada === null) return ["si se realizó"];
  const f: string[] = [];
  if (e.realizada) {
    if (e.planeada === null || (e.planeada === false && !e.realizadaCie9))
      f.push("cirugía realizada");
    if (e.complicaciones === null || (e.complicaciones && !e.complicacionesTexto.trim()))
      f.push("complicaciones");
    if (sangradoMl(e) === null) f.push("sangrado");
    if (e.salida <= e.entrada) f.push("horas");
    if (e.herida === null) f.push("tipo de herida");
    if (e.material.length && !e.material.some((m) => m.usado && m.cantidad > 0))
      f.push("material usado");
  } else {
    if (!e.tipo) f.push("suspendida o cancelada");
    else if (!e.causa || !causasDe(e.tipo).includes(e.causa)) f.push("la causa");
  }
  return f;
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
  };
}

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
