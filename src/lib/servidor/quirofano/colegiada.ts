"use server";

import { headers } from "next/headers";
import { clienteServidor } from "@/lib/datos/servidor";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { origenPublico } from "@/lib/servidor/origen";
import { trasCerrarColegiada, type EnlaceTrasCierre } from "./envio-enlace";
import { rangoDiasValido, type EstadoColegiada, type Junta } from "@/lib/dominio/quirofano/ciclo";

/**
 * Acciones del ciclo de la colegiada (Q4A, 0982). Solo el moderador (el jefe dueño de la
 * plataforma de fábrica y los moderadores nombrados): lo comprueba la base, que toma la unidad de
 * la sesión (nunca del navegador). Los ids que llegan (junta, ciclo) se buscan dentro de esa
 * unidad: uno ajeno es «no existe».
 *
 * Cada una devuelve `{ ok: true, … }` o `{ ok: false, error, codigo }` con el mensaje en llano (los
 * de la base ya lo son). No refrescan la pantalla: la pantalla vuelve a leer el estado (y el canal
 * `quirofano:<unidad>` avisa a las demás).
 */

export type CodigoError = "sin_permiso" | "conflicto" | "no_existe" | "datos" | "regla";
export type Resultado<T = object> =
  ({ ok: true } & T) | { ok: false; error: string; codigo: CodigoError | null };

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";

function fallo(error: { code?: string; message?: string } | null): {
  ok: false;
  error: string;
  codigo: CodigoError | null;
} {
  const m = error?.message?.trim() || NO_SE_PUDO;
  const conPunto = /[.!?]$/.test(m) ? m : `${m}.`;
  switch (error?.code) {
    case "42501":
      return { ok: false, error: "Solo el moderador de la colegiada.", codigo: "sin_permiso" };
    case "40001":
      return {
        ok: false,
        error: "Alguien cambió esto mientras lo veías. Vuelve a cargar.",
        codigo: "conflicto",
      };
    case "P0002":
      return { ok: false, error: "Ya no existe. Vuelve a cargar.", codigo: "no_existe" };
    case "22023":
      return { ok: false, error: conPunto, codigo: "datos" };
    case "P0001":
      return { ok: false, error: conPunto, codigo: "regla" };
    default:
      return { ok: false, error: NO_SE_PUDO, codigo: null };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATO_NO_VALIDO = { ok: false as const, error: "Revisa los datos.", codigo: "datos" as const };
const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const version = (v: unknown): number | undefined =>
  Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined;

export async function leerEstadoColegiadaAccion(): Promise<EstadoColegiada | null> {
  return leerEstadoColegiada(await clienteServidor());
}

/** Lo que se puede cambiar de una junta (lo que falte no cambia). */
export type CambiosJunta = Partial<
  Pick<Junta, "dia" | "hora" | "rango" | "apertura" | "aperturaDia" | "aperturaHora" | "limiteHora">
>;

function datosJunta(c: CambiosJunta): Record<string, unknown> | null {
  const d: Record<string, unknown> = {};
  if (c.dia !== undefined) {
    if (!Number.isInteger(c.dia) || c.dia < 1 || c.dia > 5) return null;
    d.dia = c.dia;
  }
  for (const [llave, valor] of [
    ["hora", c.hora],
    ["limite_hora", c.limiteHora],
  ] as const) {
    if (valor === undefined) continue;
    if (typeof valor !== "string" || !HORA.test(valor)) return null;
    d[llave] = valor;
  }
  if (c.rango !== undefined) {
    if (!Array.isArray(c.rango) || !rangoDiasValido(c.rango)) return null;
    d.rango = c.rango;
  }
  if (c.apertura !== undefined) {
    if (c.apertura !== "dia" && c.apertura !== "al_cerrar") return null;
    d.apertura = c.apertura;
  }
  if (c.aperturaDia !== undefined && c.aperturaDia !== null) {
    if (!Number.isInteger(c.aperturaDia) || c.aperturaDia < 1 || c.aperturaDia > 5) return null;
    d.apertura_dia = c.aperturaDia;
  }
  if (c.aperturaHora !== undefined && c.aperturaHora !== null) {
    if (!HORA.test(c.aperturaHora)) return null;
    d.apertura_hora = c.aperturaHora;
  }
  return d;
}

/** Agrega (`id` nulo) o cambia una junta. */
export async function guardarJuntaAccion(
  id: string | null,
  cambios: CambiosJunta,
  versionActual?: number | null,
): Promise<Resultado<{ id: string }>> {
  if (id !== null && !esId(id)) return DATO_NO_VALIDO;
  const datos = datosJunta(cambios ?? {});
  if (!datos) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_junta", {
    p_junta: id as string,
    p_datos: datos as never,
    p_version: version(versionActual),
  });
  if (error || typeof data !== "string") return fallo(error);
  return { ok: true, id: data };
}

export async function quitarJuntaAccion(
  id: string,
  versionActual?: number | null,
): Promise<Resultado> {
  if (!esId(id)) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_quitar_junta", { p_junta: id, p_version: version(versionActual) });
  if (error) return fallo(error);
  return { ok: true };
}

export async function pausarColegiadaAccion(
  pausar: boolean,
): Promise<Resultado<{ pausada: boolean }>> {
  if (typeof pausar !== "boolean") return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_pausar_colegiada", { p_pausar: pausar });
  if (error) return fallo(error);
  return { ok: true, pausada: (data as { pausada?: boolean } | null)?.pausada === true };
}

/** «Abrir la carga antes»: el próximo ciclo (de esa junta, o el que abre primero). */
export async function abrirCicloAccion(juntaId?: string | null): Promise<Resultado> {
  if (juntaId != null && !esId(juntaId)) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_abrir_ciclo", juntaId ? { p_junta: juntaId } : {});
  if (error) return fallo(error);
  return { ok: true };
}

export async function iniciarJuntaAccion(
  cicloId: string,
  versionActual?: number | null,
): Promise<Resultado> {
  if (!esId(cicloId)) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_iniciar_junta", { p_ciclo: cicloId, p_version: version(versionActual) });
  if (error) return fallo(error);
  return { ok: true };
}

/** «Adelantar» o «retrasar»: la junta a ese instante (ISO; lo arma la pantalla en la zona de la unidad). */
export async function moverJuntaAccion(
  cicloId: string,
  juntaEn: string,
  versionActual?: number | null,
): Promise<Resultado> {
  if (!esId(cicloId) || typeof juntaEn !== "string" || Number.isNaN(Date.parse(juntaEn)))
    return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_mover_junta", {
    p_ciclo: cicloId,
    p_junta_en: new Date(juntaEn).toISOString(),
    p_version: version(versionActual),
  });
  if (error) return fallo(error);
  return { ok: true };
}

export async function cerrarColegiadaAccion(
  cicloId: string,
  versionActual?: number | null,
): Promise<Resultado<{ autorizadas: number; enlace: EnlaceTrasCierre }>> {
  if (!esId(cicloId)) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_cerrar_colegiada", { p_ciclo: cicloId, p_version: version(versionActual) });
  if (error) return fallo(error);
  // E4C: el acta ya nació en la base (al cerrar); aquí el enlace público del ciclo y su envío
  // (envio-enlace.ts). Nunca tumba el cierre.
  const enlace = await trasCerrarColegiada(cliente, cicloId, origenPublico(await headers()));
  return {
    ok: true,
    autorizadas: Number((data as { autorizadas?: number } | null)?.autorizadas ?? 0),
    enlace,
  };
}
