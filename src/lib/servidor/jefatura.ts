"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  destinoTrasEntrar,
  ipDeCabeceras,
  LIMITE_ENTRADA_JEFE,
  RUTA_ENTRAR_JEFE,
} from "@/lib/acceso/canje";
import {
  comprobar,
  cuentasSinRespuesta,
  leer,
  NO_SE_PUDO_COMPROBAR,
  SIN_COMPROBAR,
  SIN_LEER,
  TEXTO_INSTALACION_SIN_LEER,
  TEXTO_SIN_COMPROBAR,
} from "@/lib/acceso/sin-comprobar";
import { pasoPendiente, sesionAnterior } from "@/lib/datos/acceso";
import { clienteServidor } from "@/lib/datos/servidor";
import { COOKIE_PERSONA, OPCIONES_COOKIE_PERSONA } from "@/lib/navegacion/pestana";
import { origenPublico } from "@/lib/servidor/origen";
import { resumenDePersona } from "@/lib/servidor/persona-pestana";
import { estadoCuenta, pasoDeCuenta } from "@/lib/datos/sesion";
import {
  claveDeIntento,
  registrarIntento,
  revocarSesion,
} from "@/lib/servidor/privilegiado/acceso";
import {
  crearInstalacionCuenta,
  instalacionVigente,
  instalarCuenta,
} from "@/lib/servidor/privilegiado/credenciales";

/**
 * Acciones del servidor de la jefatura que necesitan la clave de servicio (freno de intentos y
 * revocar la sesión del dispositivo al entrar). Los enlaces personales van por src/lib/servidor/enlaces.ts, con la sesión del jefe. Cada una comprueba por su cuenta, con la sesión de quien llama, que es el jefe del
 * servicio; la clave de servicio solo se usa después y solo para su propio servicio.
 */

export interface EstadoEntrada {
  error: string | null;
  /** Se devuelve para que el formulario no lo borre tras un intento fallido. */
  correo?: string;
}

const ERROR_GENERICO = "El correo o la contraseña no son correctos.";
const DEMASIADOS = "Demasiados intentos. Espera unos minutos y vuelve a probar.";

/**
 * Entrada del jefe con correo y contraseña (Parte XI §11.2). Mismo error para todo rechazo; si no se
 * pudo comprobar (base, red o servicio de cuentas), se dice eso, exista o no la cuenta.
 */
export async function entrarComoJefe(
  _previo: EstadoEntrada,
  datos: FormData,
): Promise<EstadoEntrada> {
  const correo = String(datos.get("correo") ?? "").trim();
  const contrasena = String(datos.get("contrasena") ?? "");
  const siguiente = String(datos.get("siguiente") ?? "");
  if (!correo || !contrasena) return { error: "Escribe tu correo y tu contraseña.", correo };

  const ip = ipDeCabeceras(await headers());
  // El intento se cuenta antes de probar la contraseña, en su propia llamada.
  const permitido = await comprobar(
    registrarIntento(
      claveDeIntento("entrar_jefe", ip),
      LIMITE_ENTRADA_JEFE.maximo,
      LIMITE_ENTRADA_JEFE.ventanaSegundos,
    ),
  );
  if (permitido === SIN_COMPROBAR) return { error: TEXTO_SIN_COMPROBAR, correo };
  if (!permitido) return { error: DEMASIADOS, correo };

  const cliente = await clienteServidor();
  // Si este navegador traía una sesión de dispositivo, se reemplaza y se revoca al entrar.
  const anterior = await sesionAnterior(cliente);

  const { data: entrada, error } = await cliente.auth.signInWithPassword({
    email: correo,
    password: contrasena,
  });
  if (error) {
    // 401: el servicio de cuentas no nos atendió a nosotros; sus datos ni se miraron.
    if (cuentasSinRespuesta(error) || error.status === 401)
      return { error: TEXTO_SIN_COMPROBAR, correo };
    return { error: error.status === 429 ? DEMASIADOS : ERROR_GENERICO, correo };
  }

  const cuenta = await comprobar(estadoCuenta(cliente));
  if (cuenta === SIN_COMPROBAR) {
    // Tampoco entra, pero no es culpa de su contraseña.
    await cliente.auth.signOut({ scope: "local" }).catch(() => undefined);
    return { error: TEXTO_SIN_COMPROBAR, correo };
  }
  if (!cuenta || (!cuenta.titular && !cuenta.suplenciaVigente && cuenta.grupo !== "moderador")) {
    // Cuenta válida pero no es jefe activo (ni suplente en su periodo, ni moderador de la
    // colegiada, 0810): misma respuesta.
    await cliente.auth.signOut({ scope: "local" }).catch(() => undefined);
    return { error: ERROR_GENERICO, correo };
  }
  // Solo si era del mismo servicio y unidad que la cuenta (app.revocar_sesion, 0801).
  if (anterior && entrada.user)
    await revocarSesion(anterior.id, entrada.user.id).catch(() => undefined);

  // De quién es la pestaña desde ya: la pantalla que sigue llega con esta misma respuesta.
  (await cookies()).set(
    COOKIE_PERSONA,
    resumenDePersona(cuenta.personaId),
    OPCIONES_COOKIE_PERSONA,
  );

  // Segundo factor (0082): registrar su huella o cara la primera vez; confirmarla las demás.
  const paso = pasoDeCuenta(cuenta);
  // El moderador sin jefatura (0810) va a /colegiada.
  const destino = destinoTrasEntrar(siguiente, cuenta.grupo);
  redirect(paso ? `${paso}?siguiente=${encodeURIComponent(destino)}` : destino);
}

/**
 * Cierra la sesión del jefe en este navegador. Se llama por `salirDeLaCuenta`
 * (_acceso/salir-de-la-cuenta.ts), que además vacía la pestaña y carga la entrada completa.
 */
export async function salirJefe(): Promise<void> {
  const cliente = await clienteServidor();
  await cliente.auth.signOut({ scope: "local" }).catch(() => undefined);
  redirect(RUTA_ENTRAR_JEFE);
}

export interface EstadoInstalacion {
  error: string | null;
}

/** Lo que ve quien instala su cuenta, verdadero sobre su enlace en cada caso. */
const MENSAJE_INSTALACION = {
  enlace_no_sirve: "Este enlace ya no sirve. Pide uno nuevo.",
  correo_en_uso: "Ese correo ya tiene una cuenta. Usa otro; tu enlace sigue sirviendo.",
  fallo_enlace_intacto:
    "No se pudo crear la cuenta. Vuelve a intentarlo; tu enlace sigue sirviendo.",
  fallo_enlace_gastado: "No se pudo terminar y el enlace ya se usó. Pide a tu jefe uno nuevo.",
  no_se_sabe: "No sabemos si se terminó. Abre otra vez tu enlace; si ya no sirve, pide uno nuevo.",
} as const;

/**
 * Enlace de instalación (o restablecimiento) de una cuenta (0082): consume el enlace, crea la
 * cuenta (o cambia su contraseña), entra y manda a registrar o confirmar su huella o cara.
 */
export async function instalarCuentaJefatura(
  _previo: EstadoInstalacion,
  datos: FormData,
): Promise<EstadoInstalacion> {
  const token = String(datos.get("token") ?? "");
  const correo = String(datos.get("correo") ?? "").trim() || null;
  const contrasena = String(datos.get("contrasena") ?? "");
  const otraVez = String(datos.get("otra_vez") ?? "");
  if (contrasena.length < 10) return { error: "La contraseña debe tener al menos 10 caracteres." };
  if (contrasena !== otraVez) return { error: "Las dos contraseñas no coinciden." };

  const ip = ipDeCabeceras(await headers());
  const permitido = await comprobar(
    registrarIntento(claveDeIntento("instalar_cuenta", ip), 8, 15 * 60),
  );
  if (permitido === SIN_COMPROBAR) return { error: TEXTO_SIN_COMPROBAR };
  if (!permitido) return { error: "Demasiados intentos. Espera unos minutos." };

  const vigente = await leer(instalacionVigente(token));
  if (vigente === SIN_LEER) return { error: TEXTO_INSTALACION_SIN_LEER };
  if (!vigente) return { error: "Este enlace ya no sirve. Pide uno nuevo." };
  if (!vigente.restablecer && !correo) return { error: "Escribe tu correo." };

  const cuenta = await instalarCuenta(token, correo, contrasena);
  if (!cuenta.ok) return { error: MENSAJE_INSTALACION[cuenta.motivo] };
  // Cuenta lista pero sin correo que leer (no debería pasar): que entre a mano.
  if (!cuenta.correo) redirect(RUTA_ENTRAR_JEFE);

  const cliente = await clienteServidor();
  const { error } = await cliente.auth.signInWithPassword({
    email: cuenta.correo,
    password: contrasena,
  });
  if (error) redirect(RUTA_ENTRAR_JEFE);
  // Entró otra persona: quién, lo anota la pantalla que sigue (proxy).
  (await cookies()).delete(COOKIE_PERSONA);
  redirect((await pasoPendiente(cliente)) ?? "/jefatura");
}

export type ResultadoEnlaceCuenta = { ok: true; enlace: string } | { ok: false; error: string };

/** El jefe TITULAR crea el enlace de instalación de la cuenta de su suplente (médico de base). */
export async function crearInstalacionSuplente(personaId: string): Promise<ResultadoEnlaceCuenta> {
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_puede_instalar_cuenta", { persona: personaId });
  if (error && error.code !== "42501") return NO_SE_PUDO_COMPROBAR;
  if (error || data !== true)
    return { ok: false, error: "Solo el jefe titular crea la cuenta de su suplente." };
  // Con el PIN de la cuenta (0597) no se crean cuentas: eso pide la huella o cara.
  const { data: metodo, error: errorMetodo } = await cliente.schema("app").rpc("fn_verificada_con");
  if (errorMetodo && errorMetodo.code !== "42501") return NO_SE_PUDO_COMPROBAR;
  if (errorMetodo || metodo === "pin")
    return {
      ok: false,
      error: "Para crear su cuenta, confirma primero con tu teléfono, huella o cara.",
    };
  try {
    const token = await crearInstalacionCuenta(personaId);
    return { ok: true, enlace: await urlDelEnlaceDe(`/instalar/${token}`) };
  } catch {
    return { ok: false, error: "No se pudo crear el enlace. Vuelve a intentarlo." };
  }
}

async function urlDelEnlaceDe(ruta: string): Promise<string> {
  return `${origenPublico(await headers())}${ruta}`;
}
