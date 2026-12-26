"use client";

import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import { noHuboRespuesta } from "@/lib/navegacion/acciones";

type Paso<T> = { ok: true; valor: T } | { ok: false; error: string };

/** ¿Este equipo puede usar huella, cara o el código del equipo (passkey de plataforma)? */
export async function passkeyDisponible(): Promise<boolean> {
  if (!browserSupportsWebAuthn()) return false;
  return platformAuthenticatorIsAvailable().catch(() => false);
}

const CANCELADO = "Se canceló. Vuelve a intentarlo cuando quieras.";

/**
 * Por qué no hubo huella o cara. `yaEsta` (solo al registrar en ESTE equipo): si el equipo ya tenía
 * la suya.
 */
function motivoSinHuella(error: unknown, yaEsta = CANCELADO): string {
  const nombre = error instanceof Error ? error.name : "";
  if (nombre === "NotAllowedError" || nombre === "AbortError") return CANCELADO;
  if (nombre === "InvalidStateError") return yaEsta;
  return "No se pudo confirmar. Vuelve a intentarlo.";
}

/** Registro: pide opciones al servidor, el equipo pide la huella o cara, el servidor verifica. */
export async function registrarPasskey(
  opciones: () => Promise<Paso<{ opciones: PublicKeyCredentialCreationOptionsJSON; reto: string }>>,
  verificar: (reto: string, r: RegistrationResponseJSON) => Promise<Paso<null>>,
): Promise<string | null> {
  const o = await opciones().catch(noHuboRespuesta);
  if (!o.ok) return o.error;
  let respuesta: RegistrationResponseJSON;
  try {
    respuesta = await startRegistration({ optionsJSON: o.valor.opciones });
  } catch (e) {
    // Sin «platform» pudo ser otro teléfono o una llave, y el navegador no dice cuál: no se afirma.
    const enEsteEquipo =
      o.valor.opciones.authenticatorSelection?.authenticatorAttachment === "platform";
    return motivoSinHuella(e, enEsteEquipo ? "Este equipo ya tiene tu huella o cara." : undefined);
  }
  const v = await verificar(o.valor.reto, respuesta).catch(noHuboRespuesta);
  return v.ok ? null : v.error;
}

/** Autenticación: mismo camino con la passkey ya registrada. */
export async function usarPasskey(
  opciones: () => Promise<Paso<{ opciones: PublicKeyCredentialRequestOptionsJSON; reto: string }>>,
  verificar: (reto: string, r: AuthenticationResponseJSON) => Promise<Paso<null>>,
): Promise<string | null> {
  const o = await opciones().catch(noHuboRespuesta);
  if (!o.ok) return o.error;
  let respuesta: AuthenticationResponseJSON;
  try {
    respuesta = await startAuthentication({ optionsJSON: o.valor.opciones });
  } catch (e) {
    return motivoSinHuella(e);
  }
  const v = await verificar(o.valor.reto, respuesta).catch(noHuboRespuesta);
  return v.ok ? null : v.error;
}

/** ¿Este navegador sabe usar passkeys (de este equipo o de un teléfono cercano)? */
export function webauthnDisponible(): boolean {
  return browserSupportsWebAuthn();
}

/** Autenticación cuyo servidor devuelve algo al verificar (p. ej. la entrada en un equipo nuevo). */
export async function autenticarCon<T>(
  opciones: () => Promise<Paso<{ opciones: PublicKeyCredentialRequestOptionsJSON; reto: string }>>,
  verificar: (reto: string, r: AuthenticationResponseJSON) => Promise<Paso<T>>,
): Promise<Paso<T>> {
  const o = await opciones().catch(noHuboRespuesta);
  if (!o.ok) return o;
  let respuesta: AuthenticationResponseJSON;
  try {
    respuesta = await startAuthentication({ optionsJSON: o.valor.opciones });
  } catch (e) {
    return { ok: false, error: motivoSinHuella(e) };
  }
  return verificar(o.valor.reto, respuesta).catch(noHuboRespuesta);
}
