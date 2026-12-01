/**
 * Pacientes del servicio esperando cama (0193): el paciente a cargo del servicio que no tiene cama
 * (ni del servicio ni prestada) espera en Urgencias, en "URG" de fábrica o donde el personal diga
 * por costumbre ("Pasillo 1", "Cama 10 de choque"). No es una cama: no tiene número ni entra a la
 * regla de cama única. La espera abierta viene en la fila del censo (`espera_cama`).
 *
 * Una sola forma de decirlo: "URG · Pasillo 1 · 19 h". El tiempo se mide al leer desde la hora de
 * llegada (`desde`) y la alerta usa la misma regla que los pendientes (`pasaDelUmbral`) con su
 * propio umbral (banderas.censo.espera_cama_alerta_horas, de fábrica 8 h). Puro.
 */
import { pasaDelUmbral } from "./antiguedad";
import type { ConfigCenso } from "./config";

export interface EsperaCama {
  id: string;
  /** "URG" de fábrica o el texto corto que use el personal. */
  ubicacion: string;
  desde: string;
  hasta?: string | null;
  cierre?: "cama" | "otro_servicio" | "egreso" | "fuera" | null;
  cama?: string | null;
  /**
   * No se supo la hora de llegada: `desde` es la hora del ingreso (0195). Se muestra "~19 h" y
   * "aprox."; anotar la hora la vuelve exacta.
   */
  aproximada?: boolean | null;
  /** Umbral del jefe (lo trae la fila del censo para la entrega de guardia). */
  umbral_horas?: number | null;
}

export const URG = "URG";

/** Umbral de fábrica de "lleva mucho esperando cama" (banderas.censo.espera_cama_alerta_horas). */
export const UMBRAL_ESPERA_FABRICA = 8;

/** Opciones de un toque del umbral en Configuración › Servicio (12 h: segundo nivel). */
export const UMBRALES_ESPERA = [4, 6, 8, 12, 24] as const;

/**
 * El umbral de un servicio: el ÚNICO punto de lectura en la app (espejo de app.umbral_espera_cama).
 * app.config_censo ya trae el vigente (0217): el ajuste a mano del jefe, si no el del tipo de
 * hospital (12 h segundo nivel, 8 h tercero; 0205), si no 8 h.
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

/** Dónde espera: "URG" o "URG · Pasillo 1" (sin repetir "URG" si ya lo escribieron). */
export function lugarEspera(e: Pick<EsperaCama, "ubicacion">): string {
  const u = (e.ubicacion ?? "").trim().replace(/^URG\b[\s·:,-]*/i, "");
  return u ? `${URG} · ${u}` : URG;
}

/** La marca: "URG · Pasillo 1 · 19 h". */
export function textoEspera(
  e: Pick<EsperaCama, "ubicacion" | "desde" | "aproximada">,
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
