import { paredEn } from "@/lib/dominio/fechas";

/**
 * Reglas puras del PIN de la cuenta del jefe (0597): qué decir en la pantalla de confirmación y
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
  /** Zona IANA de su unidad. */
  zona: string;
}

/** «a las 14:32» en la zona de la unidad; «el 03/12 a las 14:32» si no fue hoy. */
export function cuandoIntento(ultimo: string, zona: string, ahora: Date): string {
  const pared = paredEn(new Date(ultimo), zona);
  const hoy = paredEn(ahora, zona).slice(0, 10);
  const horaMin = pared.slice(11, 16);
  if (pared.slice(0, 10) === hoy) return `a las ${horaMin}`;
  return `el ${pared.slice(8, 10)}/${pared.slice(5, 7)} a las ${horaMin}`;
}

/** «Intentaron tu PIN 5 veces en Linux · Firefox a las 14:32». */
export function avisoIntento(i: IntentoPin, ahora: Date): string {
  const veces = i.veces === 1 ? "1 vez" : `${i.veces} veces`;
  return `Intentaron tu PIN ${veces} en ${i.equipo} ${cuandoIntento(i.ultimo, i.zona, ahora)}`;
}

/**
 * Largo del PIN de la cuenta del jefe (0821): 4 o 6 números. El de 4 que ya tenía sigue sirviendo;
 * al crearlo o cambiarlo elige uno u otro. (El PIN del personal es de 6 y es otro.)
 */
export type LargoPinJefe = 4 | 6;

/** ¿Tiene la forma de un PIN del jefe? (4 o 6 números; la base vuelve a revisarlo). */
export function esPinJefe(pin: string): boolean {
  return /^(\d{4}|\d{6})$/.test(pin);
}

export const MENSAJE_LARGO_PIN_JEFE = "El PIN son 4 o 6 números.";

/** El largo que dice la base; lo que no sea 6 es 4 (los PIN de antes de 0821). */
export function largoPinJefe(largo: number | null | undefined): LargoPinJefe {
  return largo === 6 ? 6 : 4;
}

/** Lo que la pantalla de confirmación sabe del PIN de la cuenta al pintar. */
export interface PinDeLaCuenta {
  tiene: boolean;
  /** Cuántos números tiene: el campo se envía solo al último (0821). */
  largo: LargoPinJefe;
  bloqueo: BloqueoPin | null;
  /** En este equipo se confirmó con PIN la última vez: se abre directo en el PIN. */
  preferido: boolean;
}

/** Columnas del teclado numérico (de arriba abajo y de abajo arriba). */
const COLUMNAS_TECLADO = new Set(["2580", "0852", "1470", "0741", "3690", "0963"]);

/**
 * PIN demasiado fácil de adivinar (0603 y 0821; la misma regla en app.pin_es_obvio, que es la que
 * decide). De 4: cuatro iguales (0000), cuatro seguidos hacia arriba o hacia abajo (1234, 9876),
 * ABAB (1212, 2020), AABB (1122), columnas del teclado (2580) y años 1900–2099; 408 de 10 000.
 * De 6: seis iguales (000000), seis seguidos (123456, 654321) y dos o tres que se repiten
 * (121212, 123123). Solo se revisa al crear o cambiar: un PIN ya creado sigue valiendo.
 */
export function pinObvio(pin: string): boolean {
  if (/^\d{6}$/.test(pin)) {
    return (
      /^(\d)\1{5}$/.test(pin) ||
      "0123456789".includes(pin) ||
      "9876543210".includes(pin) ||
      /^(\d\d)\1\1$/.test(pin) ||
      /^(\d{3})\1$/.test(pin)
    );
  }
  if (!/^\d{4}$/.test(pin)) return false;
  const [a, b, c, d] = [...pin].map(Number);
  return (
    (a === b && b === c && c === d) ||
    (b - a === 1 && c - b === 1 && d - c === 1) ||
    (a - b === 1 && b - c === 1 && c - d === 1) ||
    (a === c && b === d) ||
    (a === b && c === d) ||
    COLUMNAS_TECLADO.has(pin) ||
    pin.startsWith("19") ||
    pin.startsWith("20")
  );
}

export const MENSAJE_PIN_OBVIO =
  "Ese PIN es fácil de adivinar. Elige otro: sin números iguales ni seguidos, sin años y sin patrones como 1212 o 2580.";

/** Por qué en esta sesión no se puede usar el PIN (la fila de Configuración y su pantalla). */
export type MotivoSinPin = "sin_contrasena" | "sin_cuenta" | "fallo";

/** Texto corto del renglón «PIN de la computadora» cuando no se puede usar. */
export function textoSinPin(motivo: MotivoSinPin): string {
  switch (motivo) {
    case "sin_contrasena":
      return "Entra con tu correo y contraseña para crear tu PIN";
    case "sin_cuenta":
      return "Tu cuenta no puede usar PIN";
    case "fallo":
      return "No se pudo leer tu PIN · vuelve a intentarlo";
  }
}

/** Explicación larga en /jefatura/mi-pin. */
export function explicacionSinPin(motivo: MotivoSinPin): string {
  switch (motivo) {
    case "sin_contrasena":
      return "Entraste sin tu contraseña (por ejemplo, con el correo de recuperación). El PIN solo se crea y se usa después de tu correo y contraseña: sal y vuelve a entrar con ellos.";
    case "sin_cuenta":
      return "El PIN de la computadora es para la cuenta del jefe o del suplente con correo y contraseña. Esta cuenta no lo tiene.";
    case "fallo":
      return "No se pudo leer tu PIN en este momento. Vuelve a intentarlo en un momento; tu huella o cara siguen funcionando.";
  }
}

/** La confirmación venció a media pantalla: por qué. */
export function textoConfirmacionVencida(porTope: boolean): string {
  return porTope
    ? "Por seguridad, cada 7 días confirma que eres tú. Lo que tengas en pantalla se queda."
    : "Pasaron 12 horas sin usar Argus. Confirma que eres tú para seguir; lo que tengas en pantalla se queda.";
}
