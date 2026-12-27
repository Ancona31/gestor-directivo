"use server";

import { refresh } from "next/cache";
import {
  esGrado,
  TOPE_PENDIENTES,
  type AltaDeResidente,
  type SolicitudesVistas,
} from "@/lib/acceso/registro";
import { comprobar, NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import type { Resultado as ResultadoJefatura } from "@/lib/datos/jefatura/comun";
import { autorizarResidente, resolverSolicitudes } from "@/lib/datos/jefatura/solicitudes";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { congelar, type Visto } from "@/lib/dominio/guardado";
import { diaYHora } from "@/lib/acceso/cuando";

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

/** Lo visto, tal como llega: solo ids y estados. Quien no lo manda (página de antes) guarda como antes. */
function vistoLimpio(visto: unknown): Visto<SolicitudesVistas> | undefined {
  if (!visto || typeof visto !== "object") return undefined;
  return congelar(
    Object.fromEntries(
      Object.entries(visto).filter(([id, e]) => UUID.test(id) && typeof e === "string"),
    ),
  );
}

async function resolver(
  de: "jefatura" | "colegiada",
  accion: "autorizar" | "rechazar",
  ids: string[],
  visto?: Visto<SolicitudesVistas>,
): Promise<ResultadoJefatura<number>> {
  const limpios = idsLimpios(ids);
  if (!limpios) return { ok: false, error: "Solicitudes no válidas." };
  let cliente;
  if (de === "jefatura") {
    const s = await conJefatura();
    if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
    if (!s) return { ok: false, error: SIN_SESION };
    cliente = s.cliente;
  } else cliente = await clienteServidor();
  const r = await resolverSolicitudes(cliente, {
    de,
    accion,
    ids: limpios,
    visto: vistoLimpio(visto),
    sinSesion: de === "jefatura" ? SIN_SESION : SIN_MODERADOR,
  });
  if (r.refrescar) refresh();
  return r.resultado;
}

/** El moderador: «Autorizar» solicitudes de la colegiada de su unidad (1101). */
export async function autorizarSolicitudesColegiada(
  ids: string[],
  visto?: Visto<SolicitudesVistas>,
) {
  return resolver("colegiada", "autorizar", ids, visto);
}

/** El moderador: «No autorizar» (su PIN se borra en ese momento). */
export async function rechazarSolicitudesColegiada(
  ids: string[],
  visto?: Visto<SolicitudesVistas>,
) {
  return resolver("colegiada", "rechazar", ids, visto);
}

/** «Autorizar» (uno o varios): entran a Personal con su PIN ya creado. Devuelve cuántas. */
export async function autorizarSolicitudes(ids: string[], visto?: Visto<SolicitudesVistas>) {
  return resolver("jefatura", "autorizar", ids, visto);
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const fecha = (x: unknown): string | null => (typeof x === "string" && FECHA.test(x) ? x : null);

/** Tocar una guardia (o «Asignar después»): autoriza a un residente con su grado y su periodo (1600). */
export async function autorizarAlResidente(
  id: string,
  alta: AltaDeResidente,
  visto?: Visto<SolicitudesVistas>,
): Promise<ResultadoJefatura<number>> {
  const guardia = alta?.guardia ?? null;
  if (!idsLimpios([id]) || !esGrado(alta?.grado) || (guardia !== null && !UUID.test(guardia)))
    return { ok: false, error: "Solicitud no válida." };
  const s = await conJefatura();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SIN_SESION };
  const r = await autorizarResidente(s.cliente, {
    id,
    alta: { grado: alta.grado, guardia, inicio: fecha(alta.inicio), fin: fecha(alta.fin) },
    visto: vistoLimpio(visto),
    sinSesion: SIN_SESION,
  });
  if (r.refrescar) refresh();
  return r.resultado;
}

/** «No autorizar»: su PIN se borra en ese momento. */
export async function rechazarSolicitudes(ids: string[], visto?: Visto<SolicitudesVistas>) {
  return resolver("jefatura", "rechazar", ids, visto);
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
                  ? ` desde el ${diaYHora(error.hint, s.jefe.zonaHoraria)}`
                  : " mañana"
              }.`
            : "No se pudo cambiar el enlace. Vuelve a intentarlo.",
    };
  refresh();
  return { ok: true, valor: data };
}
