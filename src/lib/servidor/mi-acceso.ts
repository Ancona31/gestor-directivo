"use server";

import { esPinValido, problemaPinNuevo } from "@/lib/acceso/pin";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { clienteServidor } from "@/lib/datos/servidor";
import { PIN_NO_DISPONIBLE } from "@/lib/acceso/configuracion-acceso";
import { prehashPropio, SIN_CLAVE } from "@/lib/servidor/privilegiado/pimienta";

/**
 * Acciones de «Mi acceso» (0806) y del paso del teléfono del enlace al acceso nuevo (0808). Todas
 * con la sesión de quien llama: la base decide de quién son los equipos, el PIN y la huella, de qué
 * servicio y de qué unidad. El único id que reciben es el de UNO de sus propios equipos, y la base
 * lo busca junto con la persona de la sesión.
 */

type Hecho = { ok: true } | { ok: false; error: string };

const SIN_SESION = "Vuelve a entrar en tu teléfono y repite el cambio.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function minutosHasta(hasta: unknown): number {
  if (typeof hasta !== "string") return 10;
  return Math.max(1, Math.ceil((Date.parse(hasta) - Date.now()) / 60_000));
}

/** «Cambiar mi PIN» sin huella en este equipo: el PIN actual y el nuevo. */
export async function cambiarPinConActual(actual: string, nuevo: string): Promise<Hecho> {
  if (!esPinValido(actual)) return { ok: false, error: "PIN incorrecto." };
  const problema = problemaPinNuevo(nuevo);
  if (problema) return { ok: false, error: problema };
  const cliente = await clienteServidor();
  const [pActual, pNuevo] = await Promise.all([
    prehashPropio(cliente, actual),
    prehashPropio(cliente, nuevo),
  ]);
  if (pActual === SIN_CLAVE || pNuevo === SIN_CLAVE) return { ok: false, error: PIN_NO_DISPONIBLE };
  if (pActual === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (pNuevo === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!pActual || !pNuevo) return { ok: false, error: SIN_SESION };
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_cambiar_pin", { p_actual: pActual, p_nuevo: pNuevo });
  if (error)
    return { ok: false, error: error.code === "42501" ? SIN_SESION : "No se pudo guardar." };
  const fila = (Array.isArray(data) ? data[0] : data) as {
    resultado?: string;
    pausado_hasta?: string | null;
  } | null;
  switch (fila?.resultado) {
    case "ok":
      return { ok: true };
    case "incorrecto":
      return { ok: false, error: "PIN incorrecto." };
    case "pausado":
      return {
        ok: false,
        error: `Demasiados intentos. Vuelve a intentar en ${minutosHasta(fila.pausado_hasta)} min.`,
      };
    case "apagado":
      return {
        ok: false,
        error: "Por seguridad apagamos este PIN. Hubo muchos intentos fallidos. Crea uno nuevo.",
      };
    case "configuracion":
      return { ok: false, error: PIN_NO_DISPONIBLE };
    default:
      return { ok: false, error: "No se pudo guardar. Vuelve a intentarlo." };
  }
}

/** Cierra uno de sus otros equipos («¿Cerrar ese equipo?»). */
export async function cerrarMiEquipo(sesionId: string): Promise<Hecho> {
  if (typeof sesionId !== "string" || !UUID.test(sesionId))
    return { ok: false, error: "Ese equipo ya no está." };
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_cerrar_mi_equipo", { p_sesion: sesionId });
  if (error)
    return { ok: false, error: error.code === "42501" ? SIN_SESION : "No se pudo cerrar." };
  return data === true ? { ok: true } : { ok: false, error: "Ese equipo ya estaba cerrado." };
}

/** «Cerrar todos mis accesos»: este equipo también queda cerrado. */
export async function cerrarTodosMisAccesos(): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_cerrar_todos_mis_accesos");
  if (error)
    return { ok: false, error: error.code === "42501" ? SIN_SESION : "No se pudo cerrar." };
  return { ok: true };
}

/** Apaga el switch «Huella o cara en este equipo». */
export async function quitarHuellaAqui(): Promise<Hecho> {
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_quitar_huella_aqui");
  if (error)
    return { ok: false, error: error.code === "42501" ? SIN_SESION : "No se pudo quitar." };
  return { ok: true };
}

/** «Recordar este equipo» (si hay lugar en sus 2). */
export async function recordarEsteEquipo(): Promise<
  { ok: true; recordado: boolean } | { ok: false; error: string }
> {
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_recordar_este_equipo");
  if (error)
    return {
      ok: false,
      error:
        codigoDeSqlstate(error.code) === "sin_permiso"
          ? SIN_SESION
          : "No se pudo recordar este equipo. Vuelve a intentarlo.",
    };
  return { ok: true, recordado: data === true };
}

/**
 * Transición (0808): tras crear el PIN de 6 en el teléfono que entró con su enlace, el teléfono pasa
 * al acceso nuevo. Devuelve si quedó recordado (no, si ya tiene 2 equipos).
 */
export async function migrarMiEquipo(): Promise<
  { ok: true; recordado: boolean } | { ok: false; error: string }
> {
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_migrar_mi_equipo");
  if (error) return { ok: false, error: "No se pudo terminar. Vuelve a intentarlo." };
  return { ok: true, recordado: data === true };
}
