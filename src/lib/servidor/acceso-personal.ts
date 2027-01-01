"use server";

import { esPinAnterior, esPinValido, problemaPinNuevo } from "@/lib/acceso/pin";
import {
  NO_SE_PUDO_COMPROBAR,
  SIN_COMPROBAR,
  TEXTO_SIN_COMPROBAR,
} from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { resumenDePersona } from "@/lib/servidor/persona-pestana";
import { PIN_NO_DISPONIBLE } from "@/lib/acceso/configuracion-acceso";
import { prehashEnPiso, prehashPropio, SIN_CLAVE } from "@/lib/servidor/privilegiado/pimienta";

/**
 * Acciones del acceso del personal que la base verifica por sí sola (PIN con bcrypt, fallos por
 * persona y clase, pausas y apagado, bloqueo, cerrar un dispositivo propio): corren con la sesión
 * del dispositivo, sin la clave de servicio. El PIN nunca viaja a la base: el servidor manda su
 * prehash con la pimienta (0802; `privilegiado/pimienta.ts`), con la persona de la sesión (su
 * teléfono) o la elegida en la computadora del piso. La base nunca dice si alguien tiene PIN:
 * «sin PIN» e «incorrecto» responden igual.
 */

/** «configuracion»: la clave de los PIN del servidor falta o no es con la que se guardó (0824). */
export type ResultadoPin =
  "ok" | "incorrecto" | "pausado" | "apagado" | "terminado" | "configuracion" | "error";

export interface RespuestaPin {
  resultado: ResultadoPin;
  /** Texto para la persona (nulo con «ok»). */
  mensaje: string | null;
  /** Computadora del piso, con «ok»: de quién es ahora la pestaña (lib/navegacion/pestana.ts). */
  pestana?: string;
}

/** Minutos que faltan, redondeados hacia arriba (nunca «0 min» mientras siga en pausa). */
function minutosHasta(hasta: string | null): number {
  if (!hasta) return 10;
  return Math.max(1, Math.ceil((Date.parse(hasta) - Date.now()) / 60_000));
}

/** Textos de la maqueta (sección B): los mismos para todos, nadie averigua quién tiene PIN. */
function mensaje(r: ResultadoPin, donde: "piso" | "propio", pausadoHasta: string | null) {
  switch (r) {
    case "ok":
      return null;
    case "incorrecto":
      return donde === "piso" ? "Nombre o PIN incorrectos." : "PIN incorrecto.";
    case "pausado":
      return `Demasiados intentos. Vuelve a intentar en ${minutosHasta(pausadoHasta)} min.${
        donde === "piso" ? " Mientras tanto, no se puede entrar con ese nombre desde aquí." : ""
      }`;
    case "apagado":
      return "Por seguridad apagamos este PIN. Hubo muchos intentos fallidos. Crea uno nuevo.";
    case "terminado":
      return "Hoy no tienes acceso: terminó tu periodo o todavía no empieza. Si es un error, habla con la jefatura.";
    case "configuracion":
      return PIN_NO_DISPONIBLE;
    default:
      return "No se pudo comprobar. Vuelve a intentarlo.";
  }
}

function comoResultado(valor: unknown): ResultadoPin {
  return valor === "ok" ||
    valor === "incorrecto" ||
    valor === "pausado" ||
    valor === "apagado" ||
    valor === "terminado" ||
    valor === "configuracion"
    ? valor
    : "error";
}

/** fn_desbloquear_* devuelven (resultado, pausado_hasta); los tipos generados no los nombran. */
function respuesta(donde: "piso" | "propio", data: unknown, error: unknown): RespuestaPin {
  const fila = (data ?? null) as { resultado?: unknown; pausado_hasta?: unknown } | null;
  const resultado = error || !fila ? "error" : comoResultado(fila.resultado);
  const hasta = typeof fila?.pausado_hasta === "string" ? fila.pausado_hasta : null;
  return { resultado, mensaje: mensaje(resultado, donde, hasta) };
}

/**
 * Crear o cambiar el PIN personal (solo desde el dispositivo propio desbloqueado). `sinSesion`: este
 * equipo ya no tiene una sesión propia y abierta.
 */
export async function definirPin(
  pin: string,
): Promise<{ ok: true } | { ok: false; error: string; sinSesion?: true }> {
  const SIN_SESION = {
    ok: false,
    error: "El PIN se crea desde tu propio teléfono, desbloqueado.",
    sinSesion: true,
  } as const;
  const problema = problemaPinNuevo(pin);
  if (problema) return { ok: false, error: problema };
  const cliente = await clienteServidor();
  const prehash = await prehashPropio(cliente, pin);
  if (prehash === SIN_CLAVE) return { ok: false, error: PIN_NO_DISPONIBLE };
  if (prehash === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!prehash) return SIN_SESION;
  const { error } = await cliente.schema("app").rpc("fn_definir_pin", { prehash });
  if (error?.code === "42501") return SIN_SESION;
  if (error) return { ok: false, error: "No se pudo guardar. Vuelve a intentarlo." };
  return { ok: true };
}

/**
 * Desbloquear el teléfono propio con el PIN (solo si no tiene huella registrada). Mientras dure la
 * transición, también con el PIN de 4 de antes de quien aún no crea el de 6.
 */
export async function desbloquearConPin(pin: string): Promise<RespuestaPin> {
  const cliente = await clienteServidor({ entrando: true });
  if (esPinAnterior(pin)) {
    const { data, error } = await cliente
      .schema("app")
      .rpc("fn_desbloquear_con_pin", { pin_v1: pin });
    return respuesta("propio", data, error);
  }
  if (!esPinValido(pin)) return { resultado: "incorrecto", mensaje: "El PIN son 6 números." };
  const prehash = await prehashPropio(cliente, pin);
  if (prehash === SIN_CLAVE) return { resultado: "configuracion", mensaje: PIN_NO_DISPONIBLE };
  if (prehash === SIN_COMPROBAR) return { resultado: "error", mensaje: TEXTO_SIN_COMPROBAR };
  if (!prehash) return respuesta("propio", null, true);
  const { data, error } = await cliente.schema("app").rpc("fn_desbloquear_con_pin", { prehash });
  return respuesta("propio", data, error);
}

/** Computadora del piso: la persona elegida en la búsqueda + su PIN. */
export async function desbloquearPiso(personaId: string, pin: string): Promise<RespuestaPin> {
  const r = await probarEnPiso(personaId, pin);
  return r.resultado === "ok" ? { ...r, pestana: resumenDePersona(personaId) } : r;
}

async function probarEnPiso(personaId: string, pin: string): Promise<RespuestaPin> {
  const cliente = await clienteServidor({ entrando: true });
  if (esPinAnterior(pin)) {
    const { data, error } = await cliente
      .schema("app")
      .rpc("fn_desbloquear_piso", { persona: personaId, pin_v1: pin });
    return respuesta("piso", data, error);
  }
  if (!esPinValido(pin)) return { resultado: "incorrecto", mensaje: "El PIN son 6 números." };
  const prehash = await prehashEnPiso(cliente, personaId, pin);
  if (prehash === SIN_CLAVE) return { resultado: "configuracion", mensaje: PIN_NO_DISPONIBLE };
  if (prehash === SIN_COMPROBAR) return { resultado: "error", mensaje: TEXTO_SIN_COMPROBAR };
  if (!prehash) return respuesta("piso", null, true);
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_desbloquear_piso", { persona: personaId, prehash });
  return respuesta("piso", data, error);
}

export interface CoincidenciaPiso {
  ref: string;
  nombre: string;
  grupo: string;
  detalle: string | null;
  /** De quién sería la pestaña si entra (lib/navegacion/pestana.ts). */
  pestana: string;
}

/**
 * Computadora del piso: nombres que coinciden con lo escrito (desde 3 letras, máximo 6). Nunca la
 * lista completa ni si alguien tiene PIN.
 */
export async function buscarEnPiso(
  texto: string,
): Promise<{ ok: true; personas: CoincidenciaPiso[] } | { ok: false; error: string }> {
  const cliente = await clienteServidor({ entrando: true });
  const { data, error } = await cliente
    .schema("app")
    .rpc("buscar_en_piso", { p_texto: texto.slice(0, 120) });
  if (error) {
    return {
      ok: false,
      error:
        error.code === "54000"
          ? "Demasiadas búsquedas. Espera unos minutos."
          : "No se pudo buscar. Vuelve a intentarlo.",
    };
  }
  return {
    ok: true,
    personas: (data ?? []).map((p) => ({
      ref: p.ref,
      nombre: p.nombre,
      grupo: p.grupo,
      detalle: p.detalle,
      pestana: resumenDePersona(p.ref),
    })),
  };
}

/**
 * "Bloquear" en el teléfono y "Terminar" en la computadora del piso. Si no se pudo, falla: quien
 * llama lo dice y se queda en su sitio, con lo suyo.
 */
export async function bloquearAhora(): Promise<void> {
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_bloquear_ahora");
  if (error) throw new Error("No se pudo bloquear", { cause: error });
}

/** "¿No fuiste tú? Cerrar ese dispositivo" (solo uno de los propios). */
export async function cerrarMiDispositivo(
  sesionId: string,
  avisoId?: string,
): Promise<{ ok: boolean }> {
  const cliente = await clienteServidor();
  const { data } = await cliente
    .schema("app")
    .rpc("fn_cerrar_mi_dispositivo", { sesion: sesionId });
  if (avisoId) {
    await cliente
      .from("notificaciones")
      .update({ leida_en: new Date().toISOString() })
      .eq("id", avisoId);
  }
  return { ok: data === true };
}

/**
 * «Olvidé mi PIN» en el propio teléfono, después de confirmar con la huella o cara
 * (passkeys.ts::verificarOlvido): PIN nuevo de 6; avisa a la persona en sus otros equipos.
 */
export async function olvideConPasskey(
  pin: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const problema = problemaPinNuevo(pin);
  if (problema) return { ok: false, error: problema };
  const cliente = await clienteServidor();
  const prehash = await prehashPropio(cliente, pin);
  if (prehash === SIN_CLAVE) return { ok: false, error: PIN_NO_DISPONIBLE };
  if (prehash === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!prehash) return { ok: false, error: "El PIN se crea desde tu propio teléfono." };
  const { error } = await cliente.schema("app").rpc("fn_olvide_con_passkey", { prehash });
  if (error)
    return {
      ok: false,
      error:
        error.code === "42501"
          ? "Primero confirma con tu huella o cara."
          : "No se pudo guardar. Vuelve a intentarlo.",
    };
  return { ok: true };
}

/** Marcar un aviso propio como leído ("Fui yo"). */
export async function marcarAvisoLeido(avisoId: string): Promise<void> {
  const cliente = await clienteServidor();
  await cliente
    .from("notificaciones")
    .update({ leida_en: new Date().toISOString() })
    .eq("id", avisoId);
}
