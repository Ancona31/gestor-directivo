/**
 * «Espera cama» (0193, 0410; antes «Sin cama»): el paciente a cargo del servicio que no tiene cama
 * (ni del servicio ni prestada) está en el hospital esperándola, y siempre se dice DÓNDE:
 * Urgencias (lo de siempre; detalle opcional «Camilla 4», «Pasillo 1», «Choque»), Recuperación
 * (operado que nunca tuvo cama) u Otro (texto). No es una cama: no tiene número ni entra a la regla
 * de cama única. La espera abierta viene en la fila del censo (`espera_cama`).
 *
 * Formas de decirlo (una sola fuente):
 *  · completa: «Espera cama · Urgencias · Camilla 4» (`textoEsperaCama`);
 *  · corta, para celdas angostas: «URG · Camilla 4», «REC», «UCI» (`lugarEspera`);
 *  · con el tiempo: «URG · Camilla 4 · 19 h» (`textoEspera`).
 * El tiempo se mide al leer desde `desde`: en urgencias, la llegada a urgencias; en recuperación,
 * desde que entró a recuperación (la base no cruza un cambio de lugar). El aviso usa la misma regla
 * que los pendientes (`pasaDelUmbral`) con su propio umbral, igual para todos los lugares. Puro.
 */
import { LARGO_MAXIMO_DETALLE_ESPERA } from "./cama";
import { pasaDelUmbral } from "./antiguedad";
import type { ConfigCenso } from "./config";

/** Dónde espera cama (lista cerrada de la base, 0410). */
export type LugarEspera = "urgencias" | "recuperacion" | "otro";

export const LUGARES_ESPERA: readonly LugarEspera[] = ["urgencias", "recuperacion", "otro"];

/** Nombre del lugar: «Urgencias», «Recuperación», «Otro lugar». */
export const NOMBRE_LUGAR_ESPERA: Record<LugarEspera, string> = {
  urgencias: "Urgencias",
  recuperacion: "Recuperación",
  otro: "Otro lugar",
};

/** Abreviatura para celdas angostas (en «otro», el texto escrito). */
export const ABREVIATURA_LUGAR_ESPERA: Record<Exclude<LugarEspera, "otro">, string> = {
  urgencias: "URG",
  recuperacion: "REC",
};

/** Detalles de un toque en urgencias (más número o texto corto). */
export const DETALLES_URGENCIAS = ["Camilla", "Pasillo", "Choque"] as const;

export interface EsperaCama {
  id: string;
  /** Dónde espera; ausente en datos viejos = urgencias. */
  lugar?: LugarEspera | null;
  /** Detalle del lugar («Camilla 4»); en «otro», el lugar mismo. null = sin detalle. */
  detalle?: string | null;
  desde: string;
  hasta?: string | null;
  cierre?: "cama" | "otro_servicio" | "egreso" | "fuera" | "lugar" | null;
  cama?: string | null;
  /**
   * No se supo la hora de llegada: `desde` es la hora del ingreso (0195). Se muestra "~19 h" y
   * "aprox."; anotar la hora la vuelve exacta.
   */
  aproximada?: boolean | null;
  /** Umbral del jefe (lo trae la fila del censo para la entrega de guardia). */
  umbral_horas?: number | null;
}

export const URG = ABREVIATURA_LUGAR_ESPERA.urgencias;

/** El lugar (urgencias si no viene). */
export function lugarDe(e: Pick<EsperaCama, "lugar"> | null | undefined): LugarEspera {
  return e?.lugar === "recuperacion" || e?.lugar === "otro" ? e.lugar : "urgencias";
}

const limpio = (t: string | null | undefined) => (t ?? "").trim().replace(/\s+/g, " ");

/** Detalle sin repetir el lugar ("URG Pasillo 1" → "Pasillo 1"); "" si no hay. */
export function detalleEspera(e: Pick<EsperaCama, "lugar" | "detalle">): string {
  const d = limpio(e.detalle);
  if (lugarDe(e) === "urgencias") return d.replace(/^URG(encias)?\b[\s·:,-]*/i, "");
  if (lugarDe(e) === "recuperacion") return d.replace(/^(REC|recuperaci[oó]n)\b[\s·:,-]*/i, "");
  return d;
}

/** Nombre completo del lugar: «Urgencias», «Recuperación» o lo escrito en «otro». */
export function nombreLugarEspera(e: Pick<EsperaCama, "lugar" | "detalle">): string {
  const l = lugarDe(e);
  return l === "otro" ? detalleEspera(e) || NOMBRE_LUGAR_ESPERA.otro : NOMBRE_LUGAR_ESPERA[l];
}

/** Dónde espera, corto: «URG», «URG · Camilla 4», «REC», «UCI» (celdas angostas). */
export function lugarEspera(e: Pick<EsperaCama, "lugar" | "detalle">): string {
  const l = lugarDe(e);
  const d = detalleEspera(e);
  if (l === "otro") return d || NOMBRE_LUGAR_ESPERA.otro;
  const a = ABREVIATURA_LUGAR_ESPERA[l];
  return d ? `${a} · ${d}` : a;
}

/** Abreviatura sola: «URG», «REC» o lo escrito en «otro» (casillas de cama de los formatos). */
export function abreviaturaEspera(e: Pick<EsperaCama, "lugar" | "detalle">): string {
  const l = lugarDe(e);
  return l === "otro" ? detalleEspera(e) || NOMBRE_LUGAR_ESPERA.otro : ABREVIATURA_LUGAR_ESPERA[l];
}

/** «Espera cama · Urgencias», «Espera cama · Urgencias · Camilla 4», «Espera cama · UCI». */
export function textoEsperaCama(e: Pick<EsperaCama, "lugar" | "detalle">): string {
  const l = lugarDe(e);
  const d = detalleEspera(e);
  if (l === "otro") return `Espera cama · ${d || NOMBRE_LUGAR_ESPERA.otro}`;
  return `Espera cama · ${NOMBRE_LUGAR_ESPERA[l]}${d ? ` · ${d}` : ""}`;
}

/** «en urgencias», «en recuperación», «en UCI» (frases: «Espera cama en urgencias»). */
export function enLugarEspera(e: Pick<EsperaCama, "lugar" | "detalle">): string {
  const l = lugarDe(e);
  if (l === "otro") return `en ${detalleEspera(e) || "otro lugar"}`;
  return `en ${NOMBRE_LUGAR_ESPERA[l].toLowerCase()}`;
}

export type DetalleUrgencias = (typeof DETALLES_URGENCIAS)[number];

/**
 * «Camilla 4» → { tipo: "Camilla", resto: "4" }; «Junto a la puerta» → { tipo: null, resto: … }.
 * No recorta el final (se usa mientras se escribe); quien guarda recorta.
 */
export function partirDetalleUrgencias(detalle: string | null | undefined): {
  tipo: DetalleUrgencias | null;
  resto: string;
} {
  const d = (detalle ?? "").replace(/^\s+/, "");
  for (const t of DETALLES_URGENCIAS) {
    const m = new RegExp(`^${t}(?:\\s+|$)(.*)$`, "is").exec(d);
    if (m) return { tipo: t, resto: m[1] };
  }
  return { tipo: null, resto: d };
}

/** { tipo: "Camilla", resto: "4" } → «Camilla 4» (sin tipo, el resto). */
export function unirDetalleUrgencias(tipo: DetalleUrgencias | null, resto: string): string {
  const r = resto.replace(/^\s+/, "");
  return (tipo ? `${tipo} ${r}` : r).slice(0, LARGO_MAXIMO_DETALLE_ESPERA);
}

/** «en urgencias (Camilla 4)», «en recuperación», «en UCI»: para frases («Espera cama en …»). */
export function dondeEspera(e: Pick<EsperaCama, "lugar" | "detalle">): string {
  const d = detalleEspera(e);
  return lugarDe(e) === "otro" || !d ? enLugarEspera(e) : `${enLugarEspera(e)} (${d})`;
}

/** Umbral de fábrica de "lleva mucho esperando cama" (banderas.censo.espera_cama_alerta_horas). */
export const UMBRAL_ESPERA_FABRICA = 8;

/** Opciones de un toque del umbral en Configuración › Servicio (12 h: segundo nivel). */
export const UMBRALES_ESPERA = [4, 6, 8, 12, 24] as const;

/**
 * El umbral de un servicio: el ÚNICO punto de lectura en la app (espejo de app.umbral_espera_cama).
 * app.config_censo ya trae el vigente (0217): el ajuste a mano del jefe, si no el del tipo de
 * hospital (12 h segundo nivel, 8 h tercero; 0205), si no 8 h. Vale igual en urgencias y en
 * recuperación (el umbral del INDICADOR es otro y solo de urgencias).
 */
export function umbralEsperaCama(cfg: Pick<ConfigCenso, "espera_cama_alerta_horas">): number {
  const h = cfg.espera_cama_alerta_horas;
  return Number.isFinite(h) && h > 0 ? h : UMBRAL_ESPERA_FABRICA;
}

const MIN = 60_000;
const HORA = 60 * MIN;

/** Cuánto lleva esperando: "40 min", "19 h", hasta 47 h en horas; después "3 días". */
export function tiempoEspera(desde: string | Date, ahora: string | Date = new Date()): string {
  const ms = Math.max(0, new Date(ahora).getTime() - new Date(desde).getTime());
  if (!Number.isFinite(ms)) return "";
  if (ms < HORA) return `${Math.max(1, Math.floor(ms / MIN))} min`;
  if (ms < 48 * HORA) return `${Math.floor(ms / HORA)} h`;
  return `${Math.floor(ms / (24 * HORA))} días`;
}

/** Cuánto lleva esperando, con "~" si la hora de llegada es aproximada: "~19 h". */
export function tiempoEsperaDe(
  e: Pick<EsperaCama, "desde" | "aproximada">,
  ahora: string | Date = new Date(),
): string {
  return `${e.aproximada ? "~" : ""}${tiempoEspera(e.desde, ahora)}`;
}

/** La marca: "URG · Pasillo 1 · 19 h", "REC · 2 h". */
export function textoEspera(
  e: Pick<EsperaCama, "lugar" | "detalle" | "desde" | "aproximada">,
  ahora: string | Date = new Date(),
): string {
  return `${lugarEspera(e)} · ${tiempoEsperaDe(e, ahora)}`;
}

/** ¿Lleva esperando más del umbral? (misma regla que los pendientes antiguos). */
export function esperaPasaDelUmbral(
  e: Pick<EsperaCama, "desde"> | null | undefined,
  umbralHoras: number = UMBRAL_ESPERA_FABRICA,
  ahora: string | Date = new Date(),
): boolean {
  if (!e) return false;
  const u = Number.isFinite(umbralHoras) && umbralHoras > 0 ? umbralHoras : UMBRAL_ESPERA_FABRICA;
  return pasaDelUmbral(e.desde, u, ahora);
}

/** Cuántos esperan cama en cada lugar. */
export interface CuentaEspera {
  total: number;
  urgencias: number;
  recuperacion: number;
  otro: number;
}

export function cuentaEspera<T extends { espera_cama?: EsperaCama | null }>(
  filas: readonly T[],
): CuentaEspera {
  const c: CuentaEspera = { total: 0, urgencias: 0, recuperacion: 0, otro: 0 };
  for (const f of filas) {
    if (!f.espera_cama) continue;
    c.total++;
    c[lugarDe(f.espera_cama)]++;
  }
  return c;
}

/**
 * Desglose por lugar cuando hay de más de uno: «4 en urgencias · 1 en recuperación». null si todos
 * esperan en el mismo lugar (basta la cifra de siempre).
 */
export function desgloseEspera(c: Omit<CuentaEspera, "total">): string | null {
  const partes = [
    c.urgencias ? `${c.urgencias} en urgencias` : null,
    c.recuperacion ? `${c.recuperacion} en recuperación` : null,
    c.otro ? `${c.otro} en otro lugar` : null,
  ].filter((x): x is string => !!x);
  return partes.length > 1 ? partes.join(" · ") : null;
}

/** Lo que vio el jefe: cuántos esperan, cuántos pasan del umbral y el más antiguo. */
export function resumenEspera<T extends { espera_cama?: EsperaCama | null }>(
  filas: readonly T[],
  umbralHoras: number,
  ahora: string | Date = new Date(),
): { total: number; mucho: number; masAntiguo: T | null } {
  const esperan = filas
    .filter((f) => f.espera_cama)
    .sort((a, b) => Date.parse(a.espera_cama!.desde) - Date.parse(b.espera_cama!.desde));
  return {
    total: esperan.length,
    mucho: esperan.filter((f) => esperaPasaDelUmbral(f.espera_cama, umbralHoras, ahora)).length,
    masAntiguo: esperan[0] ?? null,
  };
}

/** Orden "más tiempo esperando primero" (los que no esperan, al final, en su orden). */
export function porTiempoDeEspera<T extends { espera_cama?: EsperaCama | null }>(
  filas: readonly T[],
): T[] {
  return [...filas].sort((a, b) => {
    const x = a.espera_cama ? Date.parse(a.espera_cama.desde) : Infinity;
    const y = b.espera_cama ? Date.parse(b.espera_cama.desde) : Infinity;
    return x === y ? 0 : x - y;
  });
}
