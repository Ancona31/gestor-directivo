/**
 * Casos de uso de Configuración › Salas y turnos y Servicios del quirófano (Q1, 0861) con el cliente
 * que se reciba: validan la forma, llaman a la base y traducen su error a `{ ok: false, error, codigo }`
 * (`codigo`: «sin_permiso», «conflicto», «no_existe», «datos», «repetido», «regla»). No conocen Next
 * (ni cookies ni refresco): las acciones de `src/lib/servidor/quirofano/configuracion.ts` les pasan
 * el cliente de la sesión. La base decide quién puede y toma la unidad de la sesión.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import type { TurnoQuirurgico } from "@/lib/dominio/quirofano/tiempo";
import type { AdmiteSala } from "@/lib/dominio/quirofano/tipos";
import { casillasParaGuardar, type CasillaSemana } from "@/lib/dominio/quirofano/tramos";

export type CodigoError =
  "sin_permiso" | "conflicto" | "no_existe" | "datos" | "repetido" | "regla";
export type Resultado<T = object> =
  ({ ok: true } & T) | { ok: false; error: string; codigo: CodigoError | null };

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";

function fallo(error: { code?: string; message?: string } | null): {
  ok: false;
  error: string;
  codigo: CodigoError | null;
} {
  const m = error?.message?.trim() || NO_SE_PUDO;
  switch (codigoDeSqlstate(error?.code)) {
    case "sin_permiso":
      return {
        ok: false,
        error: "Solo el jefe del servicio y su suplente configuran el quirófano.",
        codigo: "sin_permiso",
      };
    case "conflicto_version":
      return {
        ok: false,
        error: "Alguien cambió esto mientras lo editabas. Vuelve a cargar.",
        codigo: "conflicto",
      };
    case "no_encontrado":
      return { ok: false, error: "Ya no existe. Vuelve a cargar.", codigo: "no_existe" };
    case "dato_invalido":
      return { ok: false, error: m, codigo: "datos" };
    case "repetido":
      return { ok: false, error: m, codigo: "repetido" };
    case "regla":
      return { ok: false, error: m, codigo: "regla" };
    default:
      return { ok: false, error: NO_SE_PUDO, codigo: null };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DATO_NO_VALIDO = { ok: false as const, error: "Revisa los datos.", codigo: "datos" as const };
export const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

// ── Estreno, turnos y preparación ────────────────────────────────────────────

/** El jefe titular estrena el quirófano de su hospital (su servicio queda de anfitrión). */
export async function estrenarQuirofano(cliente: ClienteSupabase): Promise<Resultado> {
  const { error } = await cliente.schema("app").rpc("fn_estrenar_quirofano");
  return error ? fallo(error) : { ok: true };
}

/**
 * Turnos (solo los que cambian) y preparación de sala (null: no cambia). `version`: la de
 * `ConfiguracionQuirofano.version`. Devuelve la nueva.
 */
export async function guardarTurnos(
  cliente: ClienteSupabase,
  turnos: Partial<Record<TurnoQuirurgico, { inicio: string; fin: string }>>,
  preparacionMin: number | null,
  version: number | null,
): Promise<Resultado<{ version: number }>> {
  if (typeof turnos !== "object" || turnos === null) return DATO_NO_VALIDO;
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_turnos", {
    p_turnos: turnos,
    p_preparacion: preparacionMin as number,
    p_version: version as number,
  });
  return error ? fallo(error) : { ok: true, version: data as number };
}

// ── Servicios del hospital ───────────────────────────────────────────────────

export interface DatosServicioHospital {
  nombre?: string;
  abreviatura?: string;
  /** Índice de la paleta (0–11). */
  color?: number;
  opera?: boolean;
}

/** Agrega (id null) o edita un servicio del hospital. Devuelve su id. */
export async function guardarServicioHospital(
  cliente: ClienteSupabase,
  servicioId: string | null,
  datos: DatosServicioHospital,
  version: number | null,
): Promise<Resultado<{ id: string }>> {
  if (servicioId !== null && !esId(servicioId)) return DATO_NO_VALIDO;
  const p: DatosServicioHospital = {};
  if (datos.nombre !== undefined) p.nombre = String(datos.nombre);
  if (datos.abreviatura !== undefined) p.abreviatura = String(datos.abreviatura);
  if (datos.color !== undefined) p.color = datos.color;
  if (datos.opera !== undefined) p.opera = datos.opera;
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_servicio_hospital", {
    p_servicio: servicioId as string,
    p_datos: p as never,
    p_version: version as number,
  });
  return error ? fallo(error) : { ok: true, id: data as string };
}

/** Quita (desmarca) un servicio. La base dice por qué no, si tiene salas, cirugías o personas. */
export async function quitarServicioHospital(
  cliente: ClienteSupabase,
  servicioId: string,
): Promise<Resultado> {
  if (!esId(servicioId)) return DATO_NO_VALIDO;
  const { error } = await cliente
    .schema("app")
    .rpc("fn_quitar_servicio_hospital", { p_servicio: servicioId });
  return error ? fallo(error) : { ok: true };
}

/** Las casillas del catálogo: quedan marcados exactamente estos. Todo o nada. */
export async function elegirServiciosHospital(
  cliente: ClienteSupabase,
  marcados: string[],
): Promise<Resultado> {
  if (!Array.isArray(marcados) || !marcados.every(esId)) return DATO_NO_VALIDO;
  const { error } = await cliente
    .schema("app")
    .rpc("fn_elegir_servicios_hospital", { p_marcados: marcados });
  return error ? fallo(error) : { ok: true };
}

// ── Salas ────────────────────────────────────────────────────────────────────

/** Lo que cambia de una sala (lo que no venga no cambia). */
export interface DatosSala {
  nombre?: string;
  orden?: number;
  // Sin turnos ni sábado y domingo: abrir o cerrar un turno de la sala es de la rejilla de
  // Configuración › Quirófano › Colegiada (fn_mesa_guardar_dias_sala, 1187: un solo lugar).
  /** «Ofrecer los huecos libres a otros servicios». */
  ofreceHuecos?: boolean;
  /** «¿Esta sala es fija de un solo servicio?»: el servicio del hospital, o null (No). */
  fija?: string | null;
  admite?: AdmiteSala;
  /** La lista completa de servicios que pueden usarla (sala de lista). */
  permitidos?: string[];
}

function datosSalaParaBase(d: DatosSala): Record<string, unknown> | null {
  const p: Record<string, unknown> = {};
  if (d.nombre !== undefined) p.nombre = String(d.nombre);
  if (d.orden !== undefined) p.orden = d.orden;
  if (d.ofreceHuecos !== undefined) p.ofrece_huecos = d.ofreceHuecos;
  if (d.fija !== undefined) {
    if (d.fija !== null && !esId(d.fija)) return null;
    p.fija = d.fija;
  }
  if (d.admite !== undefined) p.admite = d.admite;
  if (d.permitidos !== undefined) {
    if (!Array.isArray(d.permitidos) || !d.permitidos.every(esId)) return null;
    p.permitidos = d.permitidos;
  }
  return p;
}

/**
 * Agrega (id null: «Sala N» si no trae nombre, matutino y vespertino, fin de semana, colegiada para
 * todos) o edita una sala. Volverse fija llena su semana tipo y apaga «ofrecer los huecos»; quitar
 * un servicio de la lista pasa sus casillas a «Colegiada» (ver `tramos.ts`). Devuelve su id.
 */
export async function guardarSala(
  cliente: ClienteSupabase,
  salaId: string | null,
  datos: DatosSala,
  version: number | null,
): Promise<Resultado<{ id: string }>> {
  if (salaId !== null && !esId(salaId)) return DATO_NO_VALIDO;
  const p = datosSalaParaBase(datos ?? {});
  if (!p) return DATO_NO_VALIDO;
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_sala", {
    p_sala: salaId as string,
    p_datos: p as never,
    p_version: version as number,
  });
  return error ? fallo(error) : { ok: true, id: data as string };
}

/** Quita la sala (desaparece de todo). Con cirugías programadas a futuro no se puede. */
export async function quitarSala(cliente: ClienteSupabase, salaId: string): Promise<Resultado> {
  if (!esId(salaId)) return DATO_NO_VALIDO;
  const { error } = await cliente.schema("app").rpc("fn_quitar_sala", { p_sala: salaId });
  return error ? fallo(error) : { ok: true };
}

/**
 * Casillas de la semana tipo (solo las que cambian): de quién es cada turno abierto en «Mi
 * servicio». «Sin turno» no: cerrar un turno se hace en Colegiada (1187). Devuelve la nueva versión.
 */
export async function guardarSemanaTipo(
  cliente: ClienteSupabase,
  salaId: string,
  casillas: CasillaSemana[],
  version: number | null,
): Promise<Resultado<{ version: number }>> {
  if (!esId(salaId) || !Array.isArray(casillas) || casillas.length === 0) return DATO_NO_VALIDO;
  if (casillas.some((c) => c?.asignacion === "sin_turno")) return DATO_NO_VALIDO;
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_semana_tipo", {
    p_sala: salaId,
    p_casillas: casillasParaGuardar(casillas) as never,
    p_version: version as number,
  });
  return error ? fallo(error) : { ok: true, version: data as number };
}

export interface DatosExcepcion {
  fecha: string;
  /** null: el día completo. */
  turno: TurnoQuirurgico | null;
  asignacion: "servicio" | "colegiada" | "cerrada";
  servicioHospitalId: string | null;
  motivo: string | null;
}

/**
 * Excepción por fecha (de hoy en adelante; reemplaza la del mismo tramo). Devuelve su id y cuántas
 * cirugías hay ya programadas en ese tramo (no se mueven solas: es para el aviso).
 */
export async function guardarExcepcion(
  cliente: ClienteSupabase,
  salaId: string,
  d: DatosExcepcion,
): Promise<Resultado<{ id: string; cirugias: number }>> {
  if (!esId(salaId) || !d || !FECHA.test(d.fecha)) return DATO_NO_VALIDO;
  if (d.servicioHospitalId !== null && !esId(d.servicioHospitalId)) return DATO_NO_VALIDO;
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_excepcion", {
    p_sala: salaId,
    p_fecha: d.fecha,
    p_turno: d.turno as TurnoQuirurgico,
    p_asignacion: d.asignacion,
    p_servicio_hospital: d.servicioHospitalId as string,
    p_motivo: d.motivo as string,
  });
  if (error) return fallo(error);
  const r = data as { id: string; cirugias: number };
  return { ok: true, id: r.id, cirugias: r.cirugias };
}

export async function anularExcepcion(
  cliente: ClienteSupabase,
  excepcionId: string,
): Promise<Resultado> {
  if (!esId(excepcionId)) return DATO_NO_VALIDO;
  const { error } = await cliente
    .schema("app")
    .rpc("fn_anular_excepcion", { p_excepcion: excepcionId });
  return error ? fallo(error) : { ok: true };
}
