"use server";

import { headers } from "next/headers";
import { ipDeCabeceras } from "@/lib/acceso/canje";
import { leerConfirmarCon, recordarConfirmarCon } from "@/lib/servidor/confirmar-con";
import { leerIntentosPin, leerPinCuenta } from "@/lib/servidor/pin-cuenta-lectura";
import {
  esPinJefe,
  MENSAJE_LARGO_PIN_JEFE,
  MENSAJE_PIN_OBVIO,
  mensajePinIncorrecto,
  pinObvio,
  type BloqueoPin,
  type PinDeLaCuenta,
} from "@/lib/acceso/pin-jefe";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { claveDeIntento, registrarIntento } from "@/lib/servidor/privilegiado/acceso";
import {
  definirPinCuenta,
  desbloquearPinCuenta,
  marcarIntentosVistos,
  quitarPinCuenta,
  verificarPinCuenta,
} from "@/lib/servidor/privilegiado/pin-cuenta";

/**
 * PIN de la cuenta del jefe (0597): entrar con él en vez de la passkey, y crearlo, cambiarlo,
 * quitarlo o desbloquearlo (esto último solo con la sesión verificada con passkey). Cada acción
 * comprueba la sesión en src/lib/servidor/privilegiado/pin-cuenta.ts antes de usar la clave.
 */

export type ResultadoPinJefe =
  { ok: true } | { ok: false; error: string; bloqueo?: BloqueoPin; sinPin?: boolean };

const NO_SIRVE = "No se pudo confirmar. Vuelve a intentarlo.";
const CON_PASSKEY = "Primero confirma con tu teléfono, huella o cara.";

/** Freno por IP además del de la cuenta: cada PIN cuesta un bcrypt en la base. */
const LIMITE_PIN_JEFE = { maximo: 30, ventanaSegundos: 15 * 60 } as const;

/** Confirmar la cuenta con el PIN (la pantalla tras la contraseña). */
export async function entrarConPinJefe(pin: string): Promise<ResultadoPinJefe> {
  if (!esPinJefe(pin)) return { ok: false, error: MENSAJE_LARGO_PIN_JEFE };
  const permitido = await registrarIntento(
    claveDeIntento("pin_jefe", ipDeCabeceras(await headers())),
    LIMITE_PIN_JEFE.maximo,
    LIMITE_PIN_JEFE.ventanaSegundos,
  ).catch(() => false);
  if (!permitido) return { ok: false, error: "Demasiados intentos. Entra con tu teléfono." };
  try {
    const r = await verificarPinCuenta(pin);
    if (r === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
    switch (r.resultado) {
      case "ok":
        await recordarConfirmarCon("pin");
        return { ok: true };
      case "incorrecto":
        return { ok: false, error: mensajePinIncorrecto(r.restantes) };
      case "bloqueado":
        return { ok: false, error: "", bloqueo: { hasta: r.hasta, total: false } };
      case "bloqueo_total":
        return { ok: false, error: "", bloqueo: { hasta: null, total: true } };
      case "sin_pin":
        return {
          ok: false,
          sinPin: true,
          error: "Tu cuenta ya no tiene PIN. Entra con tu teléfono.",
        };
      default:
        return { ok: false, error: "Entra con tu correo y contraseña." };
    }
  } catch {
    return { ok: false, error: NO_SIRVE };
  }
}

/** Crear o cambiar el PIN. Los obvios se rechazan aquí y, de verdad, en la base (0603). */
export async function definirPinJefe(pin: string): Promise<ResultadoPinJefe> {
  if (!esPinJefe(pin)) return { ok: false, error: MENSAJE_LARGO_PIN_JEFE };
  if (pinObvio(pin)) return { ok: false, error: MENSAJE_PIN_OBVIO };
  try {
    const r = await definirPinCuenta(pin);
    if (r === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
    if (r === "ok") return { ok: true };
    return { ok: false, error: r === "obvio" ? MENSAJE_PIN_OBVIO : CON_PASSKEY };
  } catch {
    return { ok: false, error: "No se pudo guardar. Vuelve a intentarlo." };
  }
}

/**
 * Para confirmar a media pantalla cuando la verificación venció (0603): si la cuenta tiene PIN,
 * si está bloqueado y si en este equipo se confirmó con PIN la última vez. Comprueba la sesión
 * con contraseña antes de leer (null si no lo es o si la base no contesta: queda la passkey).
 */
export async function pinParaConfirmar(): Promise<PinDeLaCuenta | null> {
  const [pin, ultimo] = await Promise.all([leerPinCuenta(), leerConfirmarCon()]);
  if (!pin?.tienePin) return null;
  return {
    tiene: true,
    largo: pin.largo ?? 4,
    bloqueo:
      pin.bloqueoTotal || pin.bloqueadoHasta
        ? { hasta: pin.bloqueadoHasta, total: pin.bloqueoTotal }
        : null,
    preferido: ultimo === "pin",
  };
}

/** Tras confirmar con la passkey a media pantalla: ¿hay intentos de su PIN que no ha visto? */
export async function hayIntentosPinSinVer(): Promise<boolean> {
  return ((await leerIntentosPin()) ?? []).some((i) => i.sinVer > 0);
}

async function conPasskey(
  accion: () => Promise<boolean | typeof SIN_COMPROBAR>,
): Promise<ResultadoPinJefe> {
  try {
    const r = await accion();
    if (r === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
    return r ? { ok: true } : { ok: false, error: CON_PASSKEY };
  } catch {
    return { ok: false, error: "No se pudo. Vuelve a intentarlo." };
  }
}

export async function quitarPinJefe(): Promise<ResultadoPinJefe> {
  return conPasskey(quitarPinCuenta);
}

/** Desbloquear al instante (todos los equipos y el tope de la cuenta). */
export async function desbloquearPinJefe(): Promise<ResultadoPinJefe> {
  return conPasskey(desbloquearPinCuenta);
}

/** «Ahora no» en el aviso: ya lo vio (el bloqueo sigue hasta que venza o lo desbloquee). */
export async function verAvisoPinJefe(): Promise<ResultadoPinJefe> {
  return conPasskey(marcarIntentosVistos);
}
