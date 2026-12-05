import { paredEnZona } from "@/lib/dominio/fechas";

/**
 * Reglas puras del PIN de la cuenta del jefe (0594): qué decir en la pantalla de confirmación y
 * en el aviso de intentos. Lo que decide de verdad (conteo, bloqueo, segundo factor) está en la
 * base; aquí solo el texto.
 */

/** Intentos por equipo antes del bloqueo de 10 min (igual que el PIN de residentes, 0081). */
export const INTENTOS_PIN_JEFE = 5;

/** Bloqueo vigente del PIN en este equipo (hasta) o de toda la cuenta (total). */
export interface BloqueoPin {
  hasta: string | null;
  total: boolean;
}

/** Minutos que faltan, redondeados hacia arriba (nunca «0 min» mientras siga bloqueado). */
export function minutosRestantes(hasta: string, ahora: Date): number {
  return Math.max(1, Math.ceil((Date.parse(hasta) - ahora.getTime()) / 60_000));
}

/** «PIN bloqueado 10 min · entra con tu teléfono»: la passkey nunca se bloquea con el PIN. */
export function mensajeBloqueoPin(b: BloqueoPin, ahora: Date): string {
  if (b.total) return "PIN apagado por demasiados intentos · entra con tu teléfono";
  const n = b.hasta ? minutosRestantes(b.hasta, ahora) : 10;
  return `PIN bloqueado ${n} min · entra con tu teléfono`;
}

/** Tras un PIN incorrecto. */
export function mensajePinIncorrecto(restantes: number | null): string {
  if (restantes == null || restantes <= 0) return "PIN incorrecto.";
  return restantes === 1
    ? "PIN incorrecto. Te queda 1 intento."
    : `PIN incorrecto. Te quedan ${restantes} intentos.`;
}

/**
 * ¿La sesión de Auth entró con contraseña? El claim `amr` de Supabase lista los métodos con que
 * se abrió la sesión ({ method: "password", timestamp } o, en versiones viejas, el texto). Una
 * sesión anónima (dispositivo), por enlace mágico o de recuperación no cuenta.
 */
export function entroConContrasena(amr: unknown): boolean {
  if (!Array.isArray(amr)) return false;
  return amr.some((m) =>
    typeof m === "string"
      ? m === "password"
      : typeof m === "object" && m !== null && (m as { method?: unknown }).method === "password",
  );
}

/** Intentos fallidos del PIN en un equipo, como los devuelve la base. */
export interface IntentoPin {
  equipo: string;
  veces: number;
  sinVer: number;
  ultimo: string;
  bloqueadoHasta: string | null;
  bloqueoTotal: boolean;
  zona: string | null;
}

/** «a las 14:32» en la zona de la unidad; «el 03/12 a las 14:32» si no fue hoy. */
export function cuandoIntento(ultimo: string, zona: string | null, ahora: Date): string {
  const pared = paredEnZona(new Date(ultimo), zona);
  const hoy = paredEnZona(ahora, zona).slice(0, 10);
  const horaMin = pared.slice(11, 16);
  if (pared.slice(0, 10) === hoy) return `a las ${horaMin}`;
  return `el ${pared.slice(8, 10)}/${pared.slice(5, 7)} a las ${horaMin}`;
}

/** «Intentaron tu PIN 5 veces en Linux · Firefox a las 14:32». */
export function avisoIntento(i: IntentoPin, ahora: Date): string {
  const veces = i.veces === 1 ? "1 vez" : `${i.veces} veces`;
  return `Intentaron tu PIN ${veces} en ${i.equipo} ${cuandoIntento(i.ultimo, i.zona, ahora)}`;
}
