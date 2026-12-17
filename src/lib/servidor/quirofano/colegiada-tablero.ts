"use server";

import { headers } from "next/headers";
import { clienteServidor } from "@/lib/datos/servidor";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { contextoAcceso } from "@/lib/datos/acceso";
import { buscarCie10 } from "@/lib/datos/quirofano/cie";
import {
  buscarProcedimientosQuirofano,
  candidatosAmplios,
  validarCodigos,
} from "@/lib/datos/quirofano/procedimientos";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
import { esTipoSangre } from "@/lib/dominio/quirofano/sangre";
import { registrarIntento } from "@/lib/servidor/privilegiado/acceso";
import { origenPublico } from "@/lib/servidor/origen";
import { trasCerrarColegiada, type EnlaceTrasCierre } from "./envio-enlace";
import {
  consultaConfigurada,
  FRENO_SUGERENCIAS,
  sugerirProcedimientos,
  type ResultadoSugerencias,
} from "./sugerencias-procedimiento";

/**
 * Acciones del tablero colegiado y de la junta (E4B, 0987–0988). Quién puede cada cosa lo decide la
 * base, que toma la unidad, el servicio y la persona de la sesión (nunca del navegador); los ids
 * que llegan se buscan dentro de esa unidad (uno ajeno es «no existe»).
 *
 * El lugar llega como «día quirúrgico + minuto»; la base lo vuelve instante con la zona de SU
 * unidad (`app.instante_quirofano`). Nada se encima: lo impone la base; su mensaje llega en llano
 * («No alcanza el tiempo quirúrgico para esta cirugía», «Ese horario se acaba de ocupar»).
 *
 * Devuelven `{ ok: true, avisos, … }` o `{ ok: false, mensaje, codigo }`. No refrescan la pantalla:
 * la pantalla pide datos frescos (y el canal `quirofano:<unidad>` avisa a las demás).
 */

export type CodigoColegiada = "sin_permiso" | "conflicto" | "no_existe" | "datos" | "regla";

export type ResultadoColegiada<T = object> =
  | ({ ok: true; avisos: string[] } & T)
  | { ok: false; mensaje: string; codigo: CodigoColegiada | null; pista?: string | null };

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const esMinuto = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 2880;
const version = (v: unknown): number | undefined =>
  Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined;
const DATOS = { ok: false as const, mensaje: "Revisa los datos.", codigo: "datos" as const };
const texto = (v: unknown, max: number): string | null => {
  const t = typeof v === "string" ? v.trim() : "";
  return t ? t.slice(0, max) : null;
};

function fallo(error: { code?: string; message?: string; hint?: string } | null): {
  ok: false;
  mensaje: string;
  codigo: CodigoColegiada | null;
  pista: string | null;
} {
  const m = error?.message?.trim() || NO_SE_PUDO;
  const conPunto = /[.!?»]$/.test(m) ? m : `${m}.`;
  const pista = error?.hint ?? null;
  switch (error?.code) {
    case "42501":
      return { ok: false, mensaje: conPunto, codigo: "sin_permiso", pista };
    case "40001":
      return {
        ok: false,
        mensaje: "Alguien la cambió mientras tanto. Vuelve a intentarlo.",
        codigo: "conflicto",
        pista,
      };
    case "P0002":
      return { ok: false, mensaje: "Ya no está. Vuelve a cargar.", codigo: "no_existe", pista };
    case "22023":
      return { ok: false, mensaje: conPunto, codigo: "datos", pista };
    case "P0001":
      return { ok: false, mensaje: conPunto, codigo: "regla", pista };
    default:
      return { ok: false, mensaje: NO_SE_PUDO, codigo: null, pista };
  }
}

const avisosDe = (d: unknown): string[] => {
  const a = (d as { avisos?: unknown } | null)?.avisos;
  return Array.isArray(a)
    ? a
        .filter((x): x is { texto: string } => !!x && typeof x.texto === "string")
        .map((x) => x.texto)
    : [];
};

export interface LugarColegiado {
  salaId: string;
  /** Día quirúrgico «AAAA-MM-DD». */
  fecha: string;
  /** Minuto dentro del día quirúrgico (el de madrugada del nocturno, ≥ 1440). */
  inicioMin: number;
}

const lugarValido = (l: LugarColegiado | null | undefined): l is LugarColegiado =>
  !!l &&
  esId(l.salaId) &&
  typeof l.fecha === "string" &&
  FECHA.test(l.fecha) &&
  esMinuto(l.inicioMin);

async function instante(cliente: ClienteSupabase, l: LugarColegiado) {
  const { data, error } = await cliente
    .schema("app")
    .rpc("instante_quirofano", { p_fecha: l.fecha, p_minuto: l.inicioMin });
  return { instante: error || typeof data !== "string" ? null : data, error };
}

/** El formulario corto (servicios que no usan Piso). */
export interface CirugiaCorta {
  paciente: string;
  nss: string;
  agregado: string;
  edad: number | null;
  diagnosticoCie10: string;
  diagnostico: string;
  procedimientoCie9: string;
  procedimiento: string;
  cirujano: string;
  duracionMin: number;
  material: boolean;
  materialTexto: string;
  sangre: { paquetes: number; tipo: string } | null;
}

function cortaParaLaBase(c: CirugiaCorta | null | undefined): Record<string, unknown> | null {
  if (!c || typeof c !== "object") return null;
  if (!Number.isInteger(c.duracionMin)) return null;
  const sangre = c.sangre ?? null;
  if (
    sangre &&
    (!Number.isInteger(sangre.paquetes) ||
      sangre.paquetes < 1 ||
      sangre.paquetes > 10 ||
      !esTipoSangre(sangre.tipo))
  )
    return null;
  return {
    paciente: texto(c.paciente, 120) ?? "",
    nss: texto(c.nss, 20) ?? "",
    agregado: texto(c.agregado, 12) ?? "",
    edad: Number.isInteger(c.edad) ? c.edad : null,
    diagnostico_cie10: texto(c.diagnosticoCie10, 12) ?? "",
    diagnostico: texto(c.diagnostico, 500),
    procedimiento_cie9: texto(c.procedimientoCie9, 12) ?? "",
    procedimiento: texto(c.procedimiento, 300),
    cirujano: texto(c.cirujano, 120) ?? "",
    duracion_min: c.duracionMin,
    material: c.material === true,
    material_texto: c.material === true ? texto(c.materialTexto, 300) : null,
    sangre: sangre ? { paquetes: sangre.paquetes, tipo: sangre.tipo } : null,
  };
}

/* ── Cargar, mover, intercambiar, recorrer, quitar ─────────────────────── */

export async function cargarColegiadaAccion(d: {
  cirugia: CirugiaCorta;
  /** Solo el moderador elige el servicio que opera; los demás cargan el suyo. */
  servicioHospitalId?: string | null;
  lugar: LugarColegiado;
  motivo?: string | null;
  clave: string;
}): Promise<ResultadoColegiada<{ programacionId: string; estado: string }>> {
  const corta = cortaParaLaBase(d?.cirugia);
  if (!d || !corta || !lugarValido(d.lugar) || !esId(d.clave)) return DATOS;
  if (d.servicioHospitalId != null && !esId(d.servicioHospitalId)) return DATOS;
  const cliente = await clienteServidor();
  const t = await instante(cliente, d.lugar);
  if (!t.instante) return fallo(t.error);
  const { data, error } = await cliente.schema("app").rpc("fn_cargar_colegiada", {
    p_cirugia: {
      ...corta,
      ...(d.servicioHospitalId ? { servicio_hospital_id: d.servicioHospitalId } : {}),
    } as never,
    p_sala: d.lugar.salaId,
    p_inicio: t.instante,
    p_motivo: texto(d.motivo, 300) ?? undefined,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  const r = (data ?? {}) as { programacion_id?: string; estado?: string };
  return {
    ok: true,
    avisos: avisosDe(data),
    programacionId: r.programacion_id ?? "",
    estado: r.estado ?? "propuesta",
  };
}

export async function moverColegiadaAccion(
  id: string,
  lugar: LugarColegiado,
  versionActual?: number | null,
  motivo?: string | null,
): Promise<ResultadoColegiada<{ lote: string | null; trasCierre: boolean }>> {
  if (!esId(id) || !lugarValido(lugar)) return DATOS;
  const cliente = await clienteServidor();
  const t = await instante(cliente, lugar);
  if (!t.instante) return fallo(t.error);
  const { data, error } = await cliente.schema("app").rpc("fn_mover_colegiada", {
    p_programacion: id,
    p_sala: lugar.salaId,
    p_inicio: t.instante,
    p_version: version(versionActual),
    p_motivo: texto(motivo, 300) ?? undefined,
  });
  if (error) return fallo(error);
  const r = (data ?? {}) as { lote?: string | null; tras_cierre?: boolean };
  return { ok: true, avisos: avisosDe(data), lote: r.lote ?? null, trasCierre: !!r.tras_cierre };
}

export async function intercambiarColegiadaAccion(
  a: { id: string; version?: number | null },
  b: { id: string; version?: number | null },
  motivo?: string | null,
): Promise<ResultadoColegiada> {
  if (!esId(a?.id) || !esId(b?.id) || a.id === b.id) return DATOS;
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_intercambiar_colegiada", {
    p_a: a.id,
    p_b: b.id,
    p_version_a: version(a.version),
    p_version_b: version(b.version),
    p_motivo: texto(motivo, 300) ?? undefined,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: avisosDe(data) };
}

export async function recorrerColegiadaAccion(
  id: string,
  lugar: LugarColegiado,
  versionActual?: number | null,
  motivo?: string | null,
): Promise<ResultadoColegiada<{ recorridas: number }>> {
  if (!esId(id) || !lugarValido(lugar)) return DATOS;
  const cliente = await clienteServidor();
  const t = await instante(cliente, lugar);
  if (!t.instante) return fallo(t.error);
  const { data, error } = await cliente.schema("app").rpc("fn_recorrer_colegiada", {
    p_programacion: id,
    p_sala: lugar.salaId,
    p_inicio: t.instante,
    p_version: version(versionActual),
    p_motivo: texto(motivo, 300) ?? undefined,
  });
  if (error) return fallo(error);
  return {
    ok: true,
    avisos: avisosDe(data),
    recorridas: Number((data as { recorridas?: number } | null)?.recorridas ?? 0),
  };
}

export async function cancelarColegiadaAccion(
  id: string,
  motivo?: string | null,
  versionActual?: number | null,
): Promise<ResultadoColegiada> {
  if (!esId(id)) return DATOS;
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_cancelar_colegiada", {
    p_programacion: id,
    p_motivo: texto(motivo, 300) ?? undefined,
    p_version: version(versionActual),
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

/* ── La junta: compromisos, asistentes, suspendidas, cerrar ────────────── */

export interface DatosCompromiso {
  cicloId?: string;
  responsablePersonalId?: string | null;
  responsableServicioHospitalId?: string | null;
  texto?: string;
  paraFecha?: string | null;
  programacionId?: string | null;
}

export async function guardarCompromisoAccion(
  id: string | null,
  d: DatosCompromiso,
  versionActual?: number | null,
  clave?: string | null,
): Promise<ResultadoColegiada<{ id: string }>> {
  if ((id !== null && !esId(id)) || !d || (clave != null && !esId(clave))) return DATOS;
  const datos: Record<string, unknown> = {};
  if (d.cicloId !== undefined) {
    if (!esId(d.cicloId)) return DATOS;
    datos.ciclo_id = d.cicloId;
  }
  for (const [llave, valor] of [
    ["responsable_personal_id", d.responsablePersonalId],
    ["responsable_servicio_hospital_id", d.responsableServicioHospitalId],
    ["programacion_id", d.programacionId],
  ] as const) {
    if (valor === undefined) continue;
    if (valor !== null && !esId(valor)) return DATOS;
    datos[llave] = valor;
  }
  if (d.texto !== undefined) datos.texto = texto(d.texto, 200) ?? "";
  if (d.paraFecha !== undefined) {
    if (d.paraFecha !== null && !FECHA.test(d.paraFecha)) return DATOS;
    datos.para_fecha = d.paraFecha;
  }
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_compromiso", {
    p_compromiso: id as string,
    p_datos: datos as never,
    p_version: version(versionActual),
    p_clave: clave ?? undefined,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [], id: String((data as { id?: string } | null)?.id ?? "") };
}

export async function anularCompromisoAccion(
  id: string,
  versionActual?: number | null,
): Promise<ResultadoColegiada> {
  if (!esId(id)) return DATOS;
  const cliente = await clienteServidor();
  const { error } = await cliente
    .schema("app")
    .rpc("fn_anular_compromiso", { p_compromiso: id, p_version: version(versionActual) });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

export async function revisarCompromisoAccion(
  id: string,
  estado: "cumplido" | "no_cumplido" | "pendiente",
  versionActual?: number | null,
): Promise<ResultadoColegiada> {
  if (!esId(id) || !["cumplido", "no_cumplido", "pendiente"].includes(estado)) return DATOS;
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_revisar_compromiso", {
    p_compromiso: id,
    p_estado: estado,
    p_version: version(versionActual),
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

export async function marcarAsistenciaAccion(
  cicloId: string,
  personalId: string,
  presente: boolean,
): Promise<ResultadoColegiada> {
  if (!esId(cicloId) || !esId(personalId) || typeof presente !== "boolean") return DATOS;
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_marcar_asistencia", {
    p_ciclo: cicloId,
    p_personal: personalId,
    p_presente: presente,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

export async function anotarSuspendidaAccion(
  cicloId: string,
  d: { servicioHospitalId: string; paciente: string; operacion: string; causa: string },
  clave: string,
): Promise<ResultadoColegiada> {
  if (!esId(cicloId) || !d || !esId(d.servicioHospitalId) || !esId(clave)) return DATOS;
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_anotar_suspendida", {
    p_ciclo: cicloId,
    p_datos: {
      servicio_hospital_id: d.servicioHospitalId,
      paciente: texto(d.paciente, 120) ?? "",
      operacion: texto(d.operacion, 200),
      causa: texto(d.causa, 120) ?? "",
    },
    p_clave: clave,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

export async function anularSuspendidaAccion(id: string): Promise<ResultadoColegiada> {
  if (!esId(id)) return DATOS;
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_anular_suspendida", { p_suspendida: id });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

export async function cerrarJuntaAccion(
  cicloId: string,
  versionActual?: number | null,
): Promise<ResultadoColegiada<{ autorizadas: number; enlace: EnlaceTrasCierre }>> {
  if (!esId(cicloId)) return DATOS;
  const cliente = await clienteServidor();
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_cerrar_colegiada", { p_ciclo: cicloId, p_version: version(versionActual) });
  if (error) return fallo(error);
  // Como el cierre desde el encabezado (colegiada.ts): el enlace del ciclo y su envío encargado.
  const enlace = await trasCerrarColegiada(cliente, cicloId, origenPublico(await headers()));
  return {
    ok: true,
    avisos: [],
    autorizadas: Number((data as { autorizadas?: number } | null)?.autorizadas ?? 0),
    enlace,
  };
}

/* ── Después del cierre: solicitar y resolver cambios ──────────────────── */

export async function solicitarCambioAccion(d: {
  tipo: "mover" | "cancelar" | "agregar";
  programacionId?: string | null;
  lugar?: LugarColegiado | null;
  /** Agregar: el formulario corto (servicios sin Piso)… */
  cirugia?: CirugiaCorta | null;
  /** …o una cirugía de la cola de consulta externa de un servicio de Argus, con su duración. */
  cirugiaId?: string | null;
  duracionMin?: number | null;
  motivo: string;
  clave: string;
}): Promise<ResultadoColegiada<{ id: string }>> {
  if (!d || !["mover", "cancelar", "agregar"].includes(d.tipo) || !esId(d.clave)) return DATOS;
  if (d.tipo !== "agregar" && !esId(d.programacionId)) return DATOS;
  const cliente = await clienteServidor();
  const propuesta: Record<string, unknown> = {};
  if (d.tipo !== "cancelar") {
    if (!lugarValido(d.lugar)) return DATOS;
    const t = await instante(cliente, d.lugar);
    if (!t.instante) return fallo(t.error);
    propuesta.sala_id = d.lugar.salaId;
    propuesta.inicio = t.instante;
  }
  if (d.tipo === "agregar") {
    if (d.cirugiaId) {
      if (!esId(d.cirugiaId) || !Number.isInteger(d.duracionMin)) return DATOS;
      propuesta.cirugia_id = d.cirugiaId;
      propuesta.duracion_min = d.duracionMin;
    } else {
      const corta = cortaParaLaBase(d.cirugia);
      if (!corta) return DATOS;
      propuesta.cirugia = corta;
    }
  }
  const { data, error } = await cliente.schema("app").rpc("fn_solicitar_cambio", {
    p_tipo: d.tipo,
    p_programacion: (d.tipo === "agregar" ? null : d.programacionId) as string,
    p_propuesta: propuesta as never,
    p_motivo: texto(d.motivo, 300) ?? "",
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [], id: String((data as { id?: string } | null)?.id ?? "") };
}

export async function resolverCambioAccion(
  id: string,
  aprobar: boolean,
  rechazo?: string | null,
  rechazoTexto?: string | null,
  versionActual?: number | null,
): Promise<ResultadoColegiada> {
  if (!esId(id) || typeof aprobar !== "boolean") return DATOS;
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_resolver_cambio", {
    p_solicitud: id,
    p_aprobar: aprobar,
    p_rechazo: rechazo ?? undefined,
    p_rechazo_texto: texto(rechazoTexto, 300) ?? undefined,
    p_version: version(versionActual),
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

/* ── Buscadores del formulario corto ───────────────────────────────────── */

/** Diagnóstico: la misma búsqueda de Piso (CIE-10 completa). */
export async function buscarCie10ColegiadaAccion(texto: string): Promise<OpcionCie[] | null> {
  const cliente = await clienteServidor();
  return buscarCie10(cliente, String(texto ?? "")).catch(() => null);
}

/**
 * Operación: el buscador de procedimientos de Quirófano de siempre (diccionario del cirujano y la
 * CIE-9 completa, solo cirugías). La base lo abre a quien ve la colegiada (0989).
 */
export async function buscarCie9ColegiadaAccion(texto: string): Promise<OpcionCie[] | null> {
  const cliente = await clienteServidor();
  return buscarProcedimientosQuirofano(cliente, String(texto ?? "")).catch(() => null);
}

/**
 * Las sugerencias del buscador de procedimientos (capa 2, la misma de las demás pantallas) para la
 * gente de la colegiada y el moderador sin servicio: con su sesión de acceso y el mismo freno por
 * persona. Solo el texto del buscador viaja; nada del paciente.
 */
export async function sugerirProcedimientoColegiadaAccion(
  texto: string,
): Promise<ResultadoSugerencias> {
  const consultar = consultaConfigurada();
  if (!consultar) return { estado: "no_disponible" };
  const cliente = await clienteServidor();
  const contexto = await contextoAcceso(cliente).catch(() => null);
  return sugerirProcedimientos(String(texto ?? ""), {
    consultar,
    async persona() {
      return contexto ? `sugerir_cie9:colegiada:${contexto.personalId}` : null;
    },
    frenar: (clave) =>
      registrarIntento(clave, FRENO_SUGERENCIAS.maximo, FRENO_SUGERENCIAS.ventanaSegundos),
    candidatos: (t) => candidatosAmplios(cliente, t),
    validar: (codigos) => validarCodigos(cliente, codigos),
  });
}
