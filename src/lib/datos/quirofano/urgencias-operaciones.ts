/**
 * Casos de uso de la cirugía de urgencia (0950) con el cliente que se reciba: validan la forma,
 * llaman a la base y traducen su error. No conocen Next: la acción de
 * `src/lib/servidor/quirofano/urgencias.ts` comprueba la sesión, les pasa su cliente y refresca.
 * La base decide quién la registra, el servicio, la unidad y la guardia en la que cuenta.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { errorComplemento } from "@/lib/dominio/complemento";
import {
  urgenciaDeLaBase,
  type CargaUrgencia,
  type Urgencia,
} from "@/lib/dominio/quirofano/urgencias";
import { nssParaGuardar } from "@/lib/dominio/quirofano/nss";

export type HechoUrgencia =
  { ok: true; urgencia: Urgencia } | { ok: false; error: string; sesionVencida?: boolean };

export const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";
const NO_SE_PUDO = "No se pudo. Revisa la conexión y vuelve a intentarlo.";
const SIN_LEER = "Se registró, pero no se pudo leer. Vuelve a cargar.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ErrorBase {
  code?: string;
  message?: string;
}

/** El mensaje de la base ya viene en llano (22023, P0001); los demás, uno fijo. */
function mensaje(error: ErrorBase | null): string {
  if (!error) return NO_SE_PUDO;
  const codigo = codigoDeSqlstate(error.code);
  if (codigo === "sin_permiso") return "Solo el personal médico del servicio registra urgencias.";
  if (codigo === "no_encontrado") return "Ese paciente ya no está en el censo. Vuelve a cargar.";
  if ((codigo === "dato_invalido" || codigo === "regla") && error.message) return error.message;
  return NO_SE_PUDO;
}

/** Regla única del NSS de Quirófano: a la base van siempre los 10 (sin el verificador). */
function pacienteConNssDeDiez(p: CargaUrgencia["p_paciente"]): CargaUrgencia["p_paciente"] {
  if (!p || typeof p !== "object" || !("nss" in p) || typeof p.nss !== "string") return p;
  return { ...p, nss: nssParaGuardar(p.nss) ?? p.nss };
}

/** Registra la urgencia (la misma clave no duplica). Devuelve el id de su cirugía. */
export async function registrarUrgencia(
  cliente: ClienteSupabase,
  carga: CargaUrgencia,
  clave: string,
): Promise<{ ok: true; cirugiaId: string } | { ok: false; error: string }> {
  if (!UUID.test(clave) || !carga || typeof carga !== "object")
    return { ok: false, error: NO_SE_PUDO };
  // 1136: los complementos son obligatorios (la base además rechaza el que es solo el nombre oficial).
  const sinComplemento =
    errorComplemento("cie10", carga.p_datos?.diagnostico_texto) ??
    errorComplemento("cie9", carga.p_datos?.procedimiento_texto);
  if (sinComplemento) return { ok: false, error: sinComplemento };
  const { data, error } = await cliente.schema("app").rpc("fn_solicitar_urgencia", {
    p_paciente: pacienteConNssDeDiez(carga.p_paciente),
    p_datos: carga.p_datos,
    p_clave: clave,
  });
  if (error || typeof data !== "string") return { ok: false, error: mensaje(error) };
  return { ok: true, cirugiaId: data };
}

/** La urgencia recién registrada, como la ve la lista (con su guardia y su folio). */
export async function leerUrgenciaRegistrada(
  cliente: ClienteSupabase,
  cirugiaId: string,
): Promise<HechoUrgencia> {
  const { data: lista } = await cliente.schema("app").rpc("urgencias_de_la_guardia");
  const todas = [
    ...((lista as { urgencias?: unknown[] } | null)?.urgencias ?? []),
    ...((lista as { sin_cerrar?: unknown[] } | null)?.sin_cerrar ?? []),
  ]
    .map(urgenciaDeLaBase)
    .filter((u): u is Urgencia => u !== null);
  const urgencia = todas.find((u) => u.cirugiaId === cirugiaId);
  if (!urgencia) return { ok: false, error: SIN_LEER };
  return { ok: true, urgencia };
}

/** Registra la urgencia y la devuelve como la ve la lista. */
export async function solicitarUrgencia(
  cliente: ClienteSupabase,
  carga: CargaUrgencia,
  clave: string,
): Promise<HechoUrgencia> {
  const r = await registrarUrgencia(cliente, carga, clave);
  return r.ok ? leerUrgenciaRegistrada(cliente, r.cirugiaId) : r;
}
