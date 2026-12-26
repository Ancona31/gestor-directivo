/**
 * La cama y dónde espera, como se veían al abrir (1431): lo que mandan sus guardados para no pisar lo que otra persona
 * cambió, y cómo se dice cada valor en la tarjeta de choque. Puro.
 */
import type { Choque, Visto } from "@/lib/dominio/guardado";
import { textoEsperaCama } from "./espera";
import type { LugarEspera } from "./espera";

/** La cama es un solo dato: cuál, y si es de otro servicio. */
export interface CamaVista {
  cama: string | null;
  ajena: boolean;
}
export type LoVistoDeCama = Visto<{ cama: CamaVista }>;

export interface EsperaVista {
  donde: { lugar: LugarEspera; detalle: string | null };
  /** Instante, tal cual lo dio la base. */
  desde: string;
}
export type LoVistoDeEspera = Visto<EsperaVista>;

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto => (x && typeof x === "object" ? (x as Objeto) : {});
const texto = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x : null);

/** «S7», «MI-4 · Medicina interna», «Sin cama · Medicina interna», «Espera cama». */
export function textoCamaVista(valor: unknown): string {
  const v = objeto(valor);
  const cama = texto(v.cama);
  if (v.ajena !== true) return cama ?? "Espera cama";
  return `${cama ?? "Sin cama"} · ${texto(v.servicio) ?? "otro servicio"}`;
}

/** Cómo se escribe cada dato de estos guardados en la tarjeta de choque. */
export function escribirDatoDeCama(dato: string, valor: unknown): string {
  if (dato === "cama") return textoCamaVista(valor);
  // Quien le prestó la cama en «Liberar y usar» ya tiene otra.
  if (dato === "cama_de_fuera") return `Quien la tenía: ${textoCamaVista(valor)}`;
  if (dato === "espera" || dato === "donde") {
    const v = objeto(valor);
    return textoEsperaCama({
      lugar: (texto(v.lugar) ?? "urgencias") as LugarEspera,
      detalle: texto(v.detalle),
    });
  }
  if (dato === "tratante") return `Médico tratante: ${texto(valor) ?? "sin asignar"}`;
  return texto(valor) ?? "";
}

/** La cama que hay ahora, si el choque es de la cama. */
export function camaDelChoque(c: Choque): (CamaVista & { servicio: string | null }) | null {
  if (c.tipo === "egresado") return null;
  const d = c.datos.find((x) => x.dato === "cama");
  if (!d) return null;
  const v = objeto(d.ahora);
  return { cama: texto(v.cama), ajena: v.ajena === true, servicio: texto(v.servicio) };
}

/** Lo que llega del navegador: solo la forma que conoce la base. null si no sirve. */
export function camaVistaValida(x: unknown): { cama: CamaVista } | null {
  const v = objeto(objeto(x).cama);
  if (typeof v.ajena !== "boolean") return null;
  if (v.cama !== null && (typeof v.cama !== "string" || v.cama.length > 20)) return null;
  return { cama: { cama: v.cama, ajena: v.ajena } };
}

export function esperaVistaValida(x: unknown): EsperaVista | null {
  const o = objeto(x);
  const d = objeto(o.donde);
  if (typeof d.lugar !== "string" || !["urgencias", "recuperacion", "otro"].includes(d.lugar))
    return null;
  if (d.detalle !== null && (typeof d.detalle !== "string" || d.detalle.length > 60)) return null;
  if (typeof o.desde !== "string" || Number.isNaN(Date.parse(o.desde))) return null;
  return { donde: { lugar: d.lugar as LugarEspera, detalle: d.detalle }, desde: o.desde };
}
