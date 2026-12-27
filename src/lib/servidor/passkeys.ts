"use server";

import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { comprobar, NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { identidadLeida } from "@/lib/datos/acceso";
import { leerMisEquipos } from "@/lib/datos/mis-equipos";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoCuenta, estadoDispositivo } from "@/lib/datos/sesion";
import {
  consumirReto,
  guardarReto,
  manejadorWebauthn,
  marcarSegundoFactor,
  passkeyParaOlvido,
  passkeyUsadaEnCuenta,
  passkeysDe,
  passkeyUsadaEnDispositivo,
  registrarPasskey,
  type Proposito,
} from "@/lib/servidor/privilegiado/credenciales";
import {
  entrarConPasskey,
  esLimiteDeAnonimos,
  personaDeCredencial,
  sujetoDeEntrada,
} from "@/lib/servidor/privilegiado/entrada";
import type { Adentro } from "@/lib/servidor/entrada";
import { configuracionWebAuthn } from "@/lib/servidor/webauthn-config";
import { DEMASIADAS_ENTRADAS } from "@/lib/acceso/configuracion-acceso";
import { SESION_SIN_HUELLA } from "@/lib/acceso/mensajes-passkey";
import { recordarConfirmarCon } from "@/lib/servidor/confirmar-con";

/**
 * Passkeys (WebAuthn) del dispositivo personal y de la cuenta del jefe, con @simplewebauthn/server.
 * El servidor genera el reto, lo guarda (un solo uso, 5 min), verifica la firma con la llave
 * pública guardada y solo entonces le dice a la base que desbloquee o marque el segundo factor
 * (clave de servicio, src/lib/servidor/privilegiado). Siempre con verificación de usuario
 * (huella, cara o código del equipo); nada biométrico sale del teléfono.
 */

type Paso<T> = { ok: true; valor: T } | { ok: false; error: string };

const NO_SIRVE = "No se pudo confirmar. Vuelve a intentarlo.";
const NO_CON_PIN = "Para registrar otra huella o cara, primero confirma con la que ya tienes.";

/**
 * ¿Esta sesión se verificó con el PIN de la cuenta (0597)? Entonces no registra otra passkey:
 * con el PIN no se consigue lo que solo da la passkey (cambiar el PIN, otra passkey). Lanza si no
 * se pudo leer.
 */
async function verificadaConPin(cliente: Awaited<ReturnType<typeof clienteServidor>>) {
  const { data, error } = await cliente.schema("app").rpc("fn_verificada_con");
  if (error && error.code !== "42501")
    throw new Error(`No se pudo leer cómo confirmó la cuenta: ${error.message}`);
  return error ? true : data === "pin";
}

/**
 * Quién llama: la sesión de dispositivo (anónima) o la cuenta (jefe), con su id de Auth. Lanza si no
 * se pudo leer.
 */
async function quien() {
  const cliente = await clienteServidor();
  const claims = await identidadLeida(cliente);
  if (!claims) return null;
  return {
    cliente,
    usuario: claims.sub as string,
    anonimo: Boolean(claims.is_anonymous),
    sesionAuth: (claims.session_id as string | undefined) ?? null,
  };
}

async function nuevoReto(sujeto: string, proposito: Proposito, reto: string): Promise<string> {
  return guardarReto(sujeto, proposito, reto);
}

// ── Dispositivo personal ─────────────────────────────────────────────────────

/** Opciones para registrar la huella o cara de ESTE dispositivo (recién dado de alta o desbloqueado). */
export async function opcionesRegistroDispositivo(): Promise<
  Paso<{ opciones: PublicKeyCredentialCreationOptionsJSON; reto: string }>
> {
  const q = await comprobar(quien());
  if (q === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!q?.anonimo) return { ok: false, error: "Abre tu enlace en este dispositivo." };
  const estado = await comprobar(estadoDispositivo(q.cliente));
  if (estado === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!estado?.nombreFijo || estado.estado !== "vigente") {
    return { ok: false, error: "Desbloquea el dispositivo primero." };
  }
  const { rpID, rpName } = await configuracionWebAuthn();
  const existentes = await passkeysDe({ sesion: q.usuario });
  // Passkey de la PERSONA (0804), reconocible: su userHandle opaco y la llave guardada en el
  // teléfono (residentKey), para entrar con huella o cara en un equipo nuevo sin escribir nada.
  const manejador = await comprobar(manejadorWebauthn(q.usuario));
  if (manejador === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!manejador) return { ok: false, error: "Desbloquea el dispositivo primero." };
  const opciones = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: estado.personaNombre ?? "Personal",
    userDisplayName: estado.personaNombre ?? "Personal",
    userID: manejador,
    attestationType: "none",
    excludeCredentials: existentes.map((c) => ({ id: c.id, transports: c.transportes })),
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      residentKey: "required",
      userVerification: "required",
    },
  });
  const reto = await nuevoReto(q.usuario, "registro_dispositivo", opciones.challenge);
  return { ok: true, valor: { opciones, reto } };
}

export async function verificarRegistroDispositivo(
  reto: string,
  respuesta: RegistrationResponseJSON,
): Promise<Paso<null>> {
  const q = await comprobar(quien());
  if (q === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!q?.anonimo) return { ok: false, error: NO_SIRVE };
  const esperado = await consumirReto(reto, q.usuario, "registro_dispositivo");
  if (!esperado)
    return { ok: false, error: "El tiempo para confirmar terminó. Vuelve a intentarlo." };
  const { rpID, origenes } = await configuracionWebAuthn();
  try {
    const r = await verifyRegistrationResponse({
      response: respuesta,
      expectedChallenge: esperado,
      expectedOrigin: origenes,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
    if (!r.verified) return { ok: false, error: NO_SIRVE };
    const { credential } = r.registrationInfo;
    await registrarPasskey({
      credencial: credential.id,
      sesion: q.usuario,
      usuario: null,
      llave: credential.publicKey,
      contador: credential.counter,
      transportes: credential.transports ?? [],
    });
    return { ok: true, valor: null };
  } catch {
    return { ok: false, error: NO_SIRVE };
  }
}

/** Opciones para desbloquear ESTE dispositivo con su passkey. */
export async function opcionesDesbloqueo(): Promise<
  Paso<{ opciones: PublicKeyCredentialRequestOptionsJSON; reto: string }>
> {
  const q = await comprobar(quien());
  if (q === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!q?.anonimo) return { ok: false, error: NO_SIRVE };
  const credenciales = await passkeysDe({ sesion: q.usuario });
  // La sesión de esta petición no tiene passkey: casi siempre, el enlace se volvió a abrir en
  // este teléfono (sesión nueva) y la pantalla de "Desbloquear" era de la anterior.
  if (credenciales.length === 0) return { ok: false, error: SESION_SIN_HUELLA };
  const { rpID } = await configuracionWebAuthn();
  const opciones = await generateAuthenticationOptions({
    rpID,
    allowCredentials: credenciales.map((c) => ({ id: c.id, transports: c.transportes })),
    userVerification: "required",
  });
  const reto = await nuevoReto(q.usuario, "desbloqueo_dispositivo", opciones.challenge);
  return { ok: true, valor: { opciones, reto } };
}

export async function verificarDesbloqueo(
  reto: string,
  respuesta: AuthenticationResponseJSON,
): Promise<Paso<null>> {
  const q = await comprobar(quien());
  if (q === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!q?.anonimo) return { ok: false, error: NO_SIRVE };
  const esperado = await consumirReto(reto, q.usuario, "desbloqueo_dispositivo");
  if (!esperado)
    return { ok: false, error: "El tiempo para confirmar terminó. Vuelve a intentarlo." };
  const credencial = (await passkeysDe({ sesion: q.usuario })).find((c) => c.id === respuesta.id);
  if (!credencial) return { ok: false, error: NO_SIRVE };
  const { rpID, origenes } = await configuracionWebAuthn();
  try {
    const r = await verifyAuthenticationResponse({
      response: respuesta,
      expectedChallenge: esperado,
      expectedOrigin: origenes,
      expectedRPID: rpID,
      credential: { id: credencial.id, publicKey: credencial.llave, counter: credencial.contador },
      requireUserVerification: true,
    });
    if (!r.verified) return { ok: false, error: NO_SIRVE };
    const ok = await passkeyUsadaEnDispositivo(
      credencial.id,
      q.usuario,
      r.authenticationInfo.newCounter,
    );
    return ok ? { ok: true, valor: null } : { ok: false, error: NO_SIRVE };
  } catch {
    return { ok: false, error: NO_SIRVE };
  }
}

// ── «Olvidé mi PIN» en el propio teléfono (0804) ─────────────────────────────

/** Opciones para confirmar con la huella o cara de la persona de ESTE equipo antes del PIN nuevo. */
export async function opcionesOlvido(): Promise<
  Paso<{ opciones: PublicKeyCredentialRequestOptionsJSON; reto: string }>
> {
  const q = await comprobar(quien());
  if (q === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!q?.anonimo) return { ok: false, error: NO_SIRVE };
  const credenciales = await passkeysDe({ sesion: q.usuario });
  if (credenciales.length === 0)
    return {
      ok: false,
      error: "Este teléfono no tiene tu huella o cara. Pide un código a la jefatura.",
    };
  const { rpID } = await configuracionWebAuthn();
  const opciones = await generateAuthenticationOptions({
    rpID,
    allowCredentials: credenciales.map((c) => ({ id: c.id, transports: c.transportes })),
    userVerification: "required",
  });
  const reto = await nuevoReto(q.usuario, "olvido_pin", opciones.challenge);
  return { ok: true, valor: { opciones, reto } };
}

/** Tras la firma: esta sesión puede crear su PIN nuevo durante 5 min (app.fn_olvide_con_passkey). */
export async function verificarOlvido(
  reto: string,
  respuesta: AuthenticationResponseJSON,
): Promise<Paso<null>> {
  const q = await comprobar(quien());
  if (q === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!q?.anonimo) return { ok: false, error: NO_SIRVE };
  const esperado = await consumirReto(reto, q.usuario, "olvido_pin");
  if (!esperado)
    return { ok: false, error: "El tiempo para confirmar terminó. Vuelve a intentarlo." };
  const credencial = (await passkeysDe({ sesion: q.usuario })).find((c) => c.id === respuesta.id);
  if (!credencial) return { ok: false, error: NO_SIRVE };
  const { rpID, origenes } = await configuracionWebAuthn();
  try {
    const r = await verifyAuthenticationResponse({
      response: respuesta,
      expectedChallenge: esperado,
      expectedOrigin: origenes,
      expectedRPID: rpID,
      credential: { id: credencial.id, publicKey: credencial.llave, counter: credencial.contador },
      requireUserVerification: true,
    });
    if (!r.verified) return { ok: false, error: NO_SIRVE };
    const ok = await passkeyParaOlvido(credencial.id, q.usuario, r.authenticationInfo.newCounter);
    return ok ? { ok: true, valor: null } : { ok: false, error: NO_SIRVE };
  } catch {
    return { ok: false, error: NO_SIRVE };
  }
}

// ── Equipo nuevo: entrar con la huella o cara de la cuenta de Apple o Google ──

/**
 * Opciones SIN allowCredentials (passkey reconocible): el teléfono ofrece las que tenga para este
 * sitio. Sin sesión todavía: el reto se guarda para un sujeto al azar en una cookie httpOnly, y
 * solo si este equipo ya recuerda su hospital.
 */
export async function opcionesEntradaConHuella(): Promise<
  Paso<{ opciones: PublicKeyCredentialRequestOptionsJSON; reto: string }>
> {
  const sujeto = await sujetoDeEntrada(true);
  if (!sujeto)
    return { ok: false, error: "Abre la dirección de tu hospital (la del QR de tu servicio)." };
  const { rpID } = await configuracionWebAuthn();
  const opciones = await generateAuthenticationOptions({ rpID, userVerification: "required" });
  const reto = await nuevoReto(sujeto, "entrada_passkey", opciones.challenge);
  return { ok: true, valor: { opciones, reto } };
}

const NO_RECONOCIDA =
  "No encontramos esa huella o cara en este hospital. Entra con tu nombre y PIN.";

/** Verifica la firma con la llave de esa persona del hospital y, si sirve, entra (boleto y sesión). */
export async function entrarConHuella(
  reto: string,
  respuesta: AuthenticationResponseJSON,
): Promise<Paso<Adentro>> {
  const sujeto = await sujetoDeEntrada(false);
  if (!sujeto) return { ok: false, error: NO_SIRVE };
  const esperado = await consumirReto(reto, sujeto, "entrada_passkey");
  if (!esperado)
    return { ok: false, error: "El tiempo para confirmar terminó. Vuelve a intentarlo." };
  const credencial = await personaDeCredencial(respuesta.id);
  if (!credencial) return { ok: false, error: NO_RECONOCIDA };
  // El userHandle que guarda el teléfono debe ser el de esa persona (si lo manda).
  const manejador = respuesta.response.userHandle
    ? Buffer.from(respuesta.response.userHandle, "base64url")
    : null;
  if (manejador && credencial.manejador && !manejador.equals(Buffer.from(credencial.manejador)))
    return { ok: false, error: NO_RECONOCIDA };
  const { rpID, origenes } = await configuracionWebAuthn();
  let contador: number;
  try {
    const r = await verifyAuthenticationResponse({
      response: respuesta,
      expectedChallenge: esperado,
      expectedOrigin: origenes,
      expectedRPID: rpID,
      credential: { id: respuesta.id, publicKey: credencial.llave, counter: credencial.contador },
      requireUserVerification: true,
    });
    if (!r.verified) return { ok: false, error: NO_SIRVE };
    contador = r.authenticationInfo.newCounter;
  } catch {
    return { ok: false, error: NO_SIRVE };
  }
  let entrada: Awaited<ReturnType<typeof entrarConPasskey>>;
  try {
    entrada = await entrarConPasskey(respuesta.id, contador);
  } catch (e) {
    if (esLimiteDeAnonimos(e)) return { ok: false, error: DEMASIADAS_ENTRADAS };
    throw e;
  }
  if (entrada.resultado === "terminado")
    return {
      ok: false,
      error:
        "Hoy no tienes acceso: terminó tu periodo o todavía no empieza. Si es un error, habla con la jefatura.",
    };
  if (!entrada.canje) return { ok: false, error: NO_RECONOCIDA };
  const { equipos, maximo } = await leerMisEquipos(entrada.canje.cliente);
  return {
    ok: true,
    valor: {
      recordado: entrada.canje.sesion.recordado,
      otros: equipos
        .filter((d) => !d.esEste)
        .map(({ id, nombre, detalle, tipo }) => ({ id, nombre, detalle, tipo })),
      maximo,
    },
  };
}

// ── Cuenta del jefe (segundo factor) ─────────────────────────────────────────

/** Registrar la passkey de la cuenta: la primera vez, o para agregar otra ya verificado. */
export async function opcionesRegistroCuenta(): Promise<
  Paso<{ opciones: PublicKeyCredentialCreationOptionsJSON; reto: string }>
> {
  const q = await comprobar(quien());
  if (q === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!q || q.anonimo) return { ok: false, error: "Entra con tu correo y contraseña." };
  const cuenta = await comprobar(estadoCuenta(q.cliente));
  if (cuenta === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!cuenta || (cuenta.tienePasskey && !cuenta.verificada)) {
    return { ok: false, error: "Primero confirma con tu huella o cara registrada." };
  }
  const conPin = cuenta.tienePasskey ? await comprobar(verificadaConPin(q.cliente)) : false;
  if (conPin === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (conPin) return { ok: false, error: NO_CON_PIN };
  const { rpID, rpName } = await configuracionWebAuthn();
  const existentes = await passkeysDe({ usuario: q.usuario });
  const opciones = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: cuenta.nombre,
    userDisplayName: cuenta.nombre,
    userID: new TextEncoder().encode(q.usuario),
    attestationType: "none",
    excludeCredentials: existentes.map((c) => ({ id: c.id, transports: c.transportes })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
  });
  const reto = await nuevoReto(q.usuario, "registro_cuenta", opciones.challenge);
  return { ok: true, valor: { opciones, reto } };
}

export async function verificarRegistroCuenta(
  reto: string,
  respuesta: RegistrationResponseJSON,
): Promise<Paso<null>> {
  const q = await comprobar(quien());
  if (q === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!q || q.anonimo || !q.sesionAuth) return { ok: false, error: NO_SIRVE };
  const yaTiene = (await passkeysDe({ usuario: q.usuario })).length > 0;
  const conPin = yaTiene ? await comprobar(verificadaConPin(q.cliente)) : false;
  if (conPin === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (conPin) return { ok: false, error: NO_CON_PIN };
  const esperado = await consumirReto(reto, q.usuario, "registro_cuenta");
  if (!esperado)
    return { ok: false, error: "El tiempo para confirmar terminó. Vuelve a intentarlo." };
  const { rpID, origenes } = await configuracionWebAuthn();
  try {
    const r = await verifyRegistrationResponse({
      response: respuesta,
      expectedChallenge: esperado,
      expectedOrigin: origenes,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
    if (!r.verified) return { ok: false, error: NO_SIRVE };
    const { credential } = r.registrationInfo;
    await registrarPasskey({
      credencial: credential.id,
      sesion: null,
      usuario: q.usuario,
      llave: credential.publicKey,
      contador: credential.counter,
      transportes: credential.transports ?? [],
    });
    // Registrarla exigió la huella o cara: esta sesión ya cuenta con segundo factor.
    await marcarSegundoFactor(q.usuario, q.sesionAuth);
    await recordarConfirmarCon("passkey").catch(() => undefined);
    return { ok: true, valor: null };
  } catch {
    return { ok: false, error: NO_SIRVE };
  }
}

export async function opcionesVerificacionCuenta(): Promise<
  Paso<{ opciones: PublicKeyCredentialRequestOptionsJSON; reto: string }>
> {
  const q = await comprobar(quien());
  if (q === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!q || q.anonimo) return { ok: false, error: "Entra con tu correo y contraseña." };
  const credenciales = await passkeysDe({ usuario: q.usuario });
  if (credenciales.length === 0)
    return { ok: false, error: "Tu cuenta aún no tiene huella registrada." };
  const { rpID } = await configuracionWebAuthn();
  const opciones = await generateAuthenticationOptions({
    rpID,
    allowCredentials: credenciales.map((c) => ({ id: c.id, transports: c.transportes })),
    userVerification: "required",
  });
  const reto = await nuevoReto(q.usuario, "verificacion_cuenta", opciones.challenge);
  return { ok: true, valor: { opciones, reto } };
}

export async function verificarCuenta(
  reto: string,
  respuesta: AuthenticationResponseJSON,
): Promise<Paso<null>> {
  const q = await comprobar(quien());
  if (q === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!q || q.anonimo || !q.sesionAuth) return { ok: false, error: NO_SIRVE };
  const esperado = await consumirReto(reto, q.usuario, "verificacion_cuenta");
  if (!esperado)
    return { ok: false, error: "El tiempo para confirmar terminó. Vuelve a intentarlo." };
  const credencial = (await passkeysDe({ usuario: q.usuario })).find((c) => c.id === respuesta.id);
  if (!credencial) return { ok: false, error: NO_SIRVE };
  const { rpID, origenes } = await configuracionWebAuthn();
  try {
    const r = await verifyAuthenticationResponse({
      response: respuesta,
      expectedChallenge: esperado,
      expectedOrigin: origenes,
      expectedRPID: rpID,
      credential: { id: credencial.id, publicKey: credencial.llave, counter: credencial.contador },
      requireUserVerification: true,
    });
    if (!r.verified) return { ok: false, error: NO_SIRVE };
    if (!(await passkeyUsadaEnCuenta(credencial.id, q.usuario, r.authenticationInfo.newCounter)))
      return { ok: false, error: NO_SIRVE };
    await marcarSegundoFactor(q.usuario, q.sesionAuth);
    await recordarConfirmarCon("passkey").catch(() => undefined);
    return { ok: true, valor: null };
  } catch {
    return { ok: false, error: NO_SIRVE };
  }
}
