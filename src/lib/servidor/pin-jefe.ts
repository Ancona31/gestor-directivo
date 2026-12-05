"use server";

import { headers } from "next/headers";
import { ipDeCabeceras } from "@/lib/acceso/canje";
import { recordarConfirmarCon } from "@/lib/servidor/confirmar-con";
import { mensajePinIncorrecto, type BloqueoPin } from "@/lib/acceso/pin-jefe";
import { claveDeIntento, registrarIntento } from "@/lib/servidor/privilegiado/acceso";
import {
  definirPinCuenta,
  desbloquearPinCuenta,
  marcarIntentosVistos,
  quitarPinCuenta,
  verificarPinCuenta,
} from "@/lib/servidor/privilegiado/pin-cuenta";

/**
 * PIN de la cuenta del jefe (0594): entrar con él en vez de la passkey, y crearlo, cambiarlo,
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
  if (!/^\d{4}$/.test(pin)) return { ok: false, error: "El PIN son 4 números." };
  const permitido = await registrarIntento(
    claveDeIntento("pin_jefe", ipDeCabeceras(await headers())),
    LIMITE_PIN_JEFE.maximo,
    LIMITE_PIN_JEFE.ventanaSegundos,
  ).catch(() => false);
  if (!permitido) return { ok: false, error: "Demasiados intentos. Entra con tu teléfono." };
  try {
    const r = await verificarPinCuenta(pin);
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

/** Crear o cambiar el PIN. */
export async function definirPinJefe(pin: string): Promise<ResultadoPinJefe> {
  if (!/^\d{4}$/.test(pin)) return { ok: false, error: "El PIN son 4 números." };
  try {
    return (await definirPinCuenta(pin)) ? { ok: true } : { ok: false, error: CON_PASSKEY };
  } catch {
    return { ok: false, error: "No se pudo guardar. Vuelve a intentarlo." };
  }
}

async function conPasskey(accion: () => Promise<boolean>): Promise<ResultadoPinJefe> {
  try {
    return (await accion()) ? { ok: true } : { ok: false, error: CON_PASSKEY };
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
