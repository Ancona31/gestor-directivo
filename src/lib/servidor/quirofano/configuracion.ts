"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import {
  leerConfiguracionQuirofano,
  leerCirugiasFuturasEnSala,
  leerUsoServicioHospital,
  type ConfiguracionQuirofano,
  type UsoServicioHospital,
} from "@/lib/datos/quirofano/configuracion";
import type { TurnoQuirurgico } from "@/lib/dominio/quirofano/tiempo";
import type { AdmiteSala } from "@/lib/dominio/quirofano/tipos";
import { casillasParaGuardar, type CasillaSemana } from "@/lib/dominio/quirofano/tramos";

/**
 * Acciones de Configuración › Salas y turnos y Servicios del quirófano (Q1, 0861). Solo el jefe y su
 * suplente del servicio anfitrión: lo comprueba la base, que toma la unidad de la sesión (nunca del
 * navegador). Los ids que llegan (sala, servicio del hospital, excepción) se buscan dentro de esa
 * unidad: uno ajeno es «no existe».
 *
 * Cada acción devuelve `{ ok: true, … }` o `{ ok: false, error, codigo }` con el mensaje en llano
 * (los de la base ya lo son: «La Sala 3 tiene 2 cirugías programadas; muévelas o cancélalas
 * primero.», «La abreviatura QX ya es de Jefatura de Quirófano»…). `codigo`: «sin_permiso»,
 * «conflicto» (alguien cambió lo mismo: volver a cargar), «no_existe», «datos», «repetido», «regla».
 * No refrescan la pantalla: eso lo decide quien llama.
 */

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
  switch (error?.code) {
    case "42501":
      return {
        ok: false,
        error: "Solo el jefe del servicio y su suplente configuran el quirófano.",
        codigo: "sin_permiso",
      };
    case "40001":
      return {
        ok: false,
        error: "Alguien cambió esto mientras lo editabas. Vuelve a cargar.",
        codigo: "conflicto",
      };
    case "P0002":
      return { ok: false, error: "Ya no existe. Vuelve a cargar.", codigo: "no_existe" };
    case "22023":
      return { ok: false, error: m, codigo: "datos" };
    case "23505":
      return { ok: false, error: m, codigo: "repetido" };
    case "P0001":
      return { ok: false, error: m, codigo: "regla" };
    default:
      return { ok: false, error: NO_SE_PUDO, codigo: null };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DATO_NO_VALIDO = { ok: false as const, error: "Revisa los datos.", codigo: "datos" as const };
const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

// ── Lecturas ─────────────────────────────────────────────────────────────────

export async function leerConfiguracionQuirofanoAccion(): Promise<ConfiguracionQuirofano | null> {
  return leerConfiguracionQuirofano(await clienteServidor());
}

export async function usoServicioHospitalAccion(
  servicioId: string,
): Promise<UsoServicioHospital | null> {
  if (!esId(servicioId)) return null;
  return leerUsoServicioHospital(await clienteServidor(), servicioId);
}

export async function cirugiasFuturasEnSalaAccion(salaId: string): Promise<number | null> {
  if (!esId(salaId)) return null;
  return leerCirugiasFuturasEnSala(await clienteServidor(), salaId);
}

// ── Estreno, turnos y preparación ────────────────────────────────────────────

/** El jefe titular estrena el quirófano de su hospital (su servicio queda de anfitrión). */
export async function estrenarQuirofanoAccion(): Promise<Resultado> {
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_estrenar_quirofano");
  return error ? fallo(error) : { ok: true };
}

/**
 * Turnos (solo los que cambian) y preparación de sala (null: no cambia). `version`: la de
 * `ConfiguracionQuirofano.version`. Devuelve la nueva.
 */
export async function guardarTurnosAccion(
  turnos: Partial<Record<TurnoQuirurgico, { inicio: string; fin: string }>>,
  preparacionMin: number | null,
  version: number | null,
): Promise<Resultado<{ version: number }>> {
  if (typeof turnos !== "object" || turnos === null) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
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
export async function guardarServicioHospitalAccion(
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
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_servicio_hospital", {
    p_servicio: servicioId as string,
    p_datos: p as never,
    p_version: version as number,
  });
  return error ? fallo(error) : { ok: true, id: data as string };
}

/** Quita (desmarca) un servicio. La base dice por qué no, si tiene salas, cirugías o personas. */
export async function quitarServicioHospitalAccion(servicioId: string): Promise<Resultado> {
  if (!esId(servicioId)) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_quitar_servicio_hospital", { p_servicio: servicioId });
  return error ? fallo(error) : { ok: true };
}

/** Las casillas del catálogo: quedan marcados exactamente estos. Todo o nada. */
export async function elegirServiciosHospitalAccion(marcados: string[]): Promise<Resultado> {
  if (!Array.isArray(marcados) || !marcados.every(esId)) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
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
  turnos?: TurnoQuirurgico[];
  /** Sábado y domingo (jornada acumulada). */
  operaFinDeSemana?: boolean;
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
  if (d.turnos !== undefined) p.turnos = d.turnos;
  if (d.operaFinDeSemana !== undefined) p.opera_fin_de_semana = d.operaFinDeSemana;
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
export async function guardarSalaAccion(
  salaId: string | null,
  datos: DatosSala,
  version: number | null,
): Promise<Resultado<{ id: string }>> {
  if (salaId !== null && !esId(salaId)) return DATO_NO_VALIDO;
  const p = datosSalaParaBase(datos ?? {});
  if (!p) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_sala", {
    p_sala: salaId as string,
    p_datos: p as never,
    p_version: version as number,
  });
  return error ? fallo(error) : { ok: true, id: data as string };
}

/** Quita la sala (desaparece de todo). Con cirugías programadas a futuro no se puede. */
export async function quitarSalaAccion(salaId: string): Promise<Resultado> {
  if (!esId(salaId)) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_quitar_sala", { p_sala: salaId });
  return error ? fallo(error) : { ok: true };
}

/** Casillas de la semana tipo (solo las que cambian). Devuelve la nueva versión de la sala. */
export async function guardarSemanaTipoAccion(
  salaId: string,
  casillas: CasillaSemana[],
  version: number | null,
): Promise<Resultado<{ version: number }>> {
  if (!esId(salaId) || !Array.isArray(casillas) || casillas.length === 0) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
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
export async function guardarExcepcionAccion(
  salaId: string,
  d: DatosExcepcion,
): Promise<Resultado<{ id: string; cirugias: number }>> {
  if (!esId(salaId) || !d || !FECHA.test(d.fecha)) return DATO_NO_VALIDO;
  if (d.servicioHospitalId !== null && !esId(d.servicioHospitalId)) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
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

export async function anularExcepcionAccion(excepcionId: string): Promise<Resultado> {
  if (!esId(excepcionId)) return DATO_NO_VALIDO;
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_anular_excepcion", { p_excepcion: excepcionId });
  return error ? fallo(error) : { ok: true };
}
