"use server";

import { refresh } from "next/cache";
import { mensajeAlAutorizar, TOPE_PENDIENTES } from "@/lib/acceso/registro";
import { comprobar, NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { fechaHoraCorta } from "@/lib/dominio/tablero";

/**
 * Jefatura › Accesos: el enlace de invitación y la bandeja de autorización (1004). Con la sesión
 * del jefe o del suplente: la base toma el servicio y la unidad de la sesión y solo actúa sobre
 * sus propias solicitudes (un id ajeno se salta). Del cliente solo llegan ids de solicitudes.
 */

const SIN_SESION = "Tu sesión de jefe terminó. Vuelve a entrar.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Resultado<T = undefined> = { ok: true; valor: T } | { ok: false; error: string };

function idsLimpios(ids: unknown): string[] | null {
  if (!Array.isArray(ids)) return null;
  const limpios = [
    ...new Set(ids.filter((x): x is string => typeof x === "string" && UUID.test(x))),
  ];
  return limpios.length >= 1 && limpios.length <= TOPE_PENDIENTES && limpios.length === ids.length
    ? limpios
    : null;
}

/** La jefatura de la sesión; null si no hay; aparte, si no se pudo leer. */
async function conJefatura() {
  const cliente = await clienteServidor();
  const jefe = await comprobar(jefeVigente(cliente));
  if (jefe === SIN_COMPROBAR) return jefe;
  return jefe ? { cliente, jefe } : null;
}

const SIN_MODERADOR = "Solo el moderador de la colegiada autoriza aquí. Vuelve a entrar.";

/** El moderador: «Autorizar» solicitudes de la colegiada de su unidad (1101). */
export async function autorizarSolicitudesColegiada(ids: string[]): Promise<Resultado<number>> {
  const limpios = idsLimpios(ids);
  if (!limpios) return { ok: false, error: "Solicitudes no válidas." };
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_autorizar_solicitudes_colegiada", { p_ids: limpios });
  if (error) return { ok: false, error: mensajeAlAutorizar(error, SIN_MODERADOR) };
  refresh();
  return { ok: true, valor: data ?? 0 };
}

/** El moderador: «No autorizar» (su PIN se borra en ese momento). */
export async function rechazarSolicitudesColegiada(ids: string[]): Promise<Resultado<number>> {
  const limpios = idsLimpios(ids);
  if (!limpios) return { ok: false, error: "Solicitudes no válidas." };
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_rechazar_solicitudes_colegiada", { p_ids: limpios });
  if (error)
    return {
      ok: false,
      error: error.code === "42501" ? SIN_MODERADOR : "No se pudo guardar. Vuelve a intentarlo.",
    };
  refresh();
  return { ok: true, valor: data ?? 0 };
}

/** «Autorizar» (uno o varios): entran a Personal con su PIN ya creado. Devuelve cuántas. */
export async function autorizarSolicitudes(ids: string[]): Promise<Resultado<number>> {
  const limpios = idsLimpios(ids);
  if (!limpios) return { ok: false, error: "Solicitudes no válidas." };
  const s = await conJefatura();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SIN_SESION };
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_autorizar_solicitudes", { p_ids: limpios });
  if (error) return { ok: false, error: mensajeAlAutorizar(error, SIN_SESION) };
  refresh();
  return { ok: true, valor: data ?? 0 };
}

/** «No autorizar»: su PIN se borra en ese momento. */
export async function rechazarSolicitudes(ids: string[]): Promise<Resultado<number>> {
  const limpios = idsLimpios(ids);
  if (!limpios) return { ok: false, error: "Solicitudes no válidas." };
  const s = await conJefatura();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SIN_SESION };
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_rechazar_solicitudes", { p_ids: limpios });
  if (error)
    return {
      ok: false,
      error: error.code === "42501" ? SIN_SESION : "No se pudo guardar. Vuelve a intentarlo.",
    };
  refresh();
  return { ok: true, valor: data ?? 0 };
}

/** «Recibir solicitudes»: enciende o apaga el enlace (el mismo enlace y el mismo cartel). */
export async function recibirSolicitudes(recibe: boolean): Promise<Resultado<boolean>> {
  if (typeof recibe !== "boolean") return { ok: false, error: "Valor no válido." };
  const s = await conJefatura();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SIN_SESION };
  const { data, error } = await s.cliente
    .schema("app")
    .rpc("fn_invitacion_recibir", { p_recibe: recibe });
  if (error)
    return {
      ok: false,
      error: error.code === "42501" ? SIN_SESION : "No se pudo cambiar. Vuelve a intentarlo.",
    };
  refresh();
  return { ok: true, valor: data === true };
}

/** «Cambiar enlace…» (jefe titular): el anterior y su cartel dejan de servir. */
export async function cambiarEnlace(): Promise<Resultado<string>> {
  const s = await conJefatura();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SIN_SESION };
  if (!s.jefe.titular) return { ok: false, error: "Solo el jefe titular cambia el enlace." };
  const { data, error } = await s.cliente.schema("app").rpc("fn_cambiar_invitacion");
  if (error || !data)
    return {
      ok: false,
      error:
        error?.code === "42501"
          ? "Solo el jefe titular cambia el enlace."
          : error?.code === "55000"
            ? `El enlace ya se cambió en las últimas 24 horas. Se puede cambiar otra vez${
                error.hint && !Number.isNaN(Date.parse(error.hint))
                  ? ` desde el ${fechaHoraCorta(error.hint)}`
                  : " mañana"
              }.`
            : "No se pudo cambiar el enlace. Vuelve a intentarlo.",
    };
  refresh();
  return { ok: true, valor: data };
}
