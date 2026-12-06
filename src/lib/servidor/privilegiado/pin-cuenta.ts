import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { describirEquipo } from "@/lib/acceso/equipo";
import { entroConContrasena, type IntentoPin } from "@/lib/acceso/pin-jefe";
import { clienteServidor } from "@/lib/datos/servidor";
import { clientePrivilegiado } from "./cliente";

/**
 * PIN de la cuenta del jefe (0597) con la clave de servicio. Ninguna función recibe ids: cada
 * una PRIMERO comprueba la sesión del navegador (JWT verificado por Supabase: cuenta no anónima,
 * abierta con contraseña, con su session_id) y solo entonces llama a la base con el usuario y la
 * sesión de Auth de ese JWT. La base vuelve a comprobar que esa cuenta está ligada a una persona
 * activa y que la sesión se verificó con passkey para lo que lo exige.
 *
 * El equipo: una cookie httpOnly propia de este navegador (32 bytes al azar) que la base solo ve
 * como SHA-256. Sirve para contar los fallos «en este equipo»; no es un secreto ni una prueba (si
 * alguien la borra, cae en el tope de toda la cuenta).
 */

export const COOKIE_EQUIPO = "gd_equipo";
const COOKIE_EQUIPO_SEGUNDOS = 400 * 24 * 60 * 60;

interface Cuenta {
  usuario: string;
  sesionAuth: string;
}

/** La cuenta de ESTA sesión, solo si entró con contraseña; null en cualquier otro caso. */
async function cuentaConContrasena(): Promise<Cuenta | null> {
  const cliente = await clienteServidor();
  const { data } = await cliente.auth.getClaims().catch(() => ({ data: null }));
  const c = data?.claims;
  if (!c?.sub || c.is_anonymous) return null;
  const sesion = (c as { session_id?: unknown }).session_id;
  if (typeof sesion !== "string" || !/^[0-9a-f-]{36}$/i.test(sesion)) return null;
  if (!entroConContrasena((c as { amr?: unknown }).amr)) return null;
  return { usuario: c.sub, sesionAuth: sesion };
}

/** SHA-256 de la cookie del equipo en el formato bytea de PostgREST; la crea si se pide. */
async function huellaEquipo(crear: boolean): Promise<string | null> {
  const almacen = await cookies();
  let valor = almacen.get(COOKIE_EQUIPO)?.value ?? null;
  if (!valor || !/^[A-Za-z0-9_-]{43}$/.test(valor)) {
    if (!crear) return null;
    valor = randomBytes(32).toString("base64url");
    almacen.set(COOKIE_EQUIPO, valor, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: COOKIE_EQUIPO_SEGUNDOS,
    });
  }
  return `\\x${createHash("sha256").update(valor).digest("hex")}`;
}

function falla(que: string, error: { message: string } | null): never {
  throw new Error(`${que} falló: ${error?.message ?? "sin datos"}`);
}

export interface EstadoPinCuenta {
  tienePin: boolean;
  bloqueadoHasta: string | null;
  bloqueoTotal: boolean;
  verificadaCon: "passkey" | "pin" | null;
}

/** Para pintar la pantalla de confirmación y la del PIN. null: no es una cuenta con contraseña. */
export async function estadoPinCuenta(): Promise<EstadoPinCuenta | null> {
  const r = await lecturaPinCuenta();
  return "estado" in r ? r.estado : null;
}

/**
 * Lo mismo, diciendo por qué no hay estado (0603: el renglón «PIN de la computadora» siempre se
 * ve y explica qué falta): la sesión no entró con contraseña, o la base no reconoce la cuenta.
 * Si la base falla, lanza (quien la llama lo dice como «no se pudo leer»).
 */
export async function lecturaPinCuenta(): Promise<
  { estado: EstadoPinCuenta } | { motivo: "sin_contrasena" | "sin_cuenta" }
> {
  const cuenta = await cuentaConContrasena();
  if (!cuenta) return { motivo: "sin_contrasena" };
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("pin_cuenta_estado", {
      usuario: cuenta.usuario,
      sesion_auth: cuenta.sesionAuth,
      equipo: (await huellaEquipo(false)) as string,
    });
  if (error) falla("pin_cuenta_estado", error);
  const fila = data?.[0];
  if (!fila) return { motivo: "sin_cuenta" };
  return {
    estado: {
      tienePin: fila.tiene_pin,
      bloqueadoHasta: fila.bloqueado_hasta ?? null,
      bloqueoTotal: fila.bloqueo_total,
      verificadaCon:
        fila.verificada_con === "passkey" || fila.verificada_con === "pin"
          ? fila.verificada_con
          : null,
    },
  };
}

export type ResultadoVerificarPin =
  | { resultado: "ok" }
  | { resultado: "incorrecto"; restantes: number | null }
  | { resultado: "bloqueado"; hasta: string | null }
  | { resultado: "bloqueo_total" }
  | { resultado: "sin_pin" }
  | { resultado: "sin_cuenta" };

/** Comprueba el PIN; si es correcto, ESTA sesión de Auth queda con su segundo factor (12 h). */
export async function verificarPinCuenta(pin: string): Promise<ResultadoVerificarPin> {
  const cuenta = await cuentaConContrasena();
  if (!cuenta) return { resultado: "sin_cuenta" };
  const equipo = await huellaEquipo(true);
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("pin_cuenta_verificar", {
      usuario: cuenta.usuario,
      sesion_auth: cuenta.sesionAuth,
      equipo: equipo as string,
      descripcion: describirEquipo((await headers()).get("user-agent")),
      pin,
    });
  if (error?.code === "42501") return { resultado: "sin_cuenta" };
  if (error) falla("pin_cuenta_verificar", error);
  const fila = data?.[0];
  switch (fila?.resultado) {
    case "ok":
      return { resultado: "ok" };
    case "incorrecto":
      return { resultado: "incorrecto", restantes: fila.restantes ?? null };
    case "bloqueado":
      return { resultado: "bloqueado", hasta: fila.bloqueado_hasta ?? null };
    case "bloqueo_total":
      return { resultado: "bloqueo_total" };
    case "sin_pin":
      return { resultado: "sin_pin" };
    default:
      return { resultado: "sin_cuenta" };
  }
}

/** Lo que exige la sesión verificada con passkey. false: no lo es (la base dijo 42501). */
async function conPasskey(
  funcion: "pin_cuenta_quitar" | "pin_cuenta_desbloquear" | "pin_cuenta_visto",
): Promise<boolean> {
  const cuenta = await cuentaConContrasena();
  if (!cuenta) return false;
  const { error } = await clientePrivilegiado()
    .schema("app")
    .rpc(funcion, { usuario: cuenta.usuario, sesion_auth: cuenta.sesionAuth });
  if (error?.code === "42501") return false;
  if (error) falla(funcion, error);
  return true;
}

/**
 * Crear o cambiar el PIN (solo con la sesión verificada con passkey). «obvio»: la base lo
 * rechazó por fácil de adivinar (0603, app.pin_es_obvio).
 */
export async function definirPinCuenta(pin: string): Promise<"ok" | "sin_passkey" | "obvio"> {
  const cuenta = await cuentaConContrasena();
  if (!cuenta) return "sin_passkey";
  const { error } = await clientePrivilegiado()
    .schema("app")
    .rpc("pin_cuenta_definir", { usuario: cuenta.usuario, sesion_auth: cuenta.sesionAuth, pin });
  if (error?.code === "42501") return "sin_passkey";
  if (error?.code === "22023" && error.message.startsWith("PIN obvio")) return "obvio";
  if (error) falla("pin_cuenta_definir", error);
  return "ok";
}

export const quitarPinCuenta = () => conPasskey("pin_cuenta_quitar");
export const desbloquearPinCuenta = () => conPasskey("pin_cuenta_desbloquear");
export const marcarIntentosVistos = () => conPasskey("pin_cuenta_visto");

/** Intentos fallidos de los últimos 30 días por equipo (solo con passkey; si no, null). */
export async function intentosPinCuenta(): Promise<IntentoPin[] | null> {
  const cuenta = await cuentaConContrasena();
  if (!cuenta) return null;
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("pin_cuenta_intentos", { usuario: cuenta.usuario, sesion_auth: cuenta.sesionAuth });
  if (error?.code === "42501") return null;
  if (error) falla("pin_cuenta_intentos", error);
  return (data ?? []).map((f) => ({
    equipo: f.descripcion,
    veces: f.veces,
    sinVer: f.sin_ver,
    ultimo: f.ultimo,
    bloqueadoHasta: f.bloqueado_hasta ?? null,
    bloqueoTotal: f.bloqueo_total,
    zona: f.zona ?? null,
  }));
}
