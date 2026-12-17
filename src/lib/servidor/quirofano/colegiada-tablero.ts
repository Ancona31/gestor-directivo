"use server";

import { headers } from "next/headers";
import { clienteServidor } from "@/lib/datos/servidor";
import { contextoAcceso } from "@/lib/datos/acceso";
import { buscarCie10 } from "@/lib/datos/quirofano/cie";
import {
  buscarProcedimientosQuirofano,
  candidatosAmplios,
  validarCodigos,
} from "@/lib/datos/quirofano/procedimientos";
import * as casos from "@/lib/datos/quirofano/colegiada-tablero-operaciones";
import type {
  CirugiaCorta,
  DatosCompromiso,
  LugarColegiado,
  ResultadoColegiada,
} from "@/lib/datos/quirofano/colegiada-tablero-operaciones";
import type { OpcionCie } from "@/lib/dominio/quirofano/cie";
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
 *
 * Aquí solo se obtiene el cliente de la sesión: validación, llamada a la base y mensajes viven en
 * `src/lib/datos/quirofano/colegiada-tablero-operaciones.ts`. El enlace tras el cierre y el freno de
 * las sugerencias (clave de servicio) se quedan aquí.
 */

export type {
  CirugiaCorta,
  CodigoColegiada,
  DatosCompromiso,
  LugarColegiado,
  ResultadoColegiada,
} from "@/lib/datos/quirofano/colegiada-tablero-operaciones";

/* ── Cargar, mover, intercambiar, recorrer, quitar ─────────────────────── */

export async function cargarColegiadaAccion(d: {
  cirugia: CirugiaCorta;
  /** Solo el moderador elige el servicio que opera; los demás cargan el suyo. */
  servicioHospitalId?: string | null;
  lugar: LugarColegiado;
  motivo?: string | null;
  clave: string;
}): Promise<ResultadoColegiada<{ programacionId: string; estado: string }>> {
  return casos.cargarColegiada(await clienteServidor(), d);
}

export async function moverColegiadaAccion(
  id: string,
  lugar: LugarColegiado,
  versionActual?: number | null,
  motivo?: string | null,
): Promise<ResultadoColegiada<{ lote: string | null; trasCierre: boolean }>> {
  return casos.moverColegiada(await clienteServidor(), id, lugar, versionActual, motivo);
}

export async function intercambiarColegiadaAccion(
  a: { id: string; version?: number | null },
  b: { id: string; version?: number | null },
  motivo?: string | null,
): Promise<ResultadoColegiada> {
  return casos.intercambiarColegiada(await clienteServidor(), a, b, motivo);
}

export async function recorrerColegiadaAccion(
  id: string,
  lugar: LugarColegiado,
  versionActual?: number | null,
  motivo?: string | null,
): Promise<ResultadoColegiada<{ recorridas: number }>> {
  return casos.recorrerColegiada(await clienteServidor(), id, lugar, versionActual, motivo);
}

export async function cancelarColegiadaAccion(
  id: string,
  motivo?: string | null,
  versionActual?: number | null,
): Promise<ResultadoColegiada> {
  return casos.cancelarColegiada(await clienteServidor(), id, motivo, versionActual);
}

/* ── La junta: compromisos, asistentes, suspendidas, cerrar ────────────── */

export async function guardarCompromisoAccion(
  id: string | null,
  d: DatosCompromiso,
  versionActual?: number | null,
  clave?: string | null,
): Promise<ResultadoColegiada<{ id: string }>> {
  return casos.guardarCompromiso(await clienteServidor(), id, d, versionActual, clave);
}

export async function anularCompromisoAccion(
  id: string,
  versionActual?: number | null,
): Promise<ResultadoColegiada> {
  return casos.anularCompromiso(await clienteServidor(), id, versionActual);
}

export async function revisarCompromisoAccion(
  id: string,
  estado: "cumplido" | "no_cumplido" | "pendiente",
  versionActual?: number | null,
): Promise<ResultadoColegiada> {
  return casos.revisarCompromiso(await clienteServidor(), id, estado, versionActual);
}

export async function marcarAsistenciaAccion(
  cicloId: string,
  personalId: string,
  presente: boolean,
): Promise<ResultadoColegiada> {
  return casos.marcarAsistencia(await clienteServidor(), cicloId, personalId, presente);
}

export async function anotarSuspendidaAccion(
  cicloId: string,
  d: { servicioHospitalId: string; paciente: string; operacion: string; causa: string },
  clave: string,
): Promise<ResultadoColegiada> {
  return casos.anotarSuspendida(await clienteServidor(), cicloId, d, clave);
}

export async function anularSuspendidaAccion(id: string): Promise<ResultadoColegiada> {
  return casos.anularSuspendida(await clienteServidor(), id);
}

export async function cerrarJuntaAccion(
  cicloId: string,
  versionActual?: number | null,
): Promise<ResultadoColegiada<{ autorizadas: number; enlace: EnlaceTrasCierre }>> {
  const cliente = await clienteServidor();
  const r = await casos.cerrarJunta(cliente, cicloId, versionActual);
  if (!r.ok) return r;
  // Como el cierre desde el encabezado (colegiada.ts): el enlace del ciclo y su envío encargado.
  const enlace = await trasCerrarColegiada(cliente, cicloId, origenPublico(await headers()));
  return { ok: true, avisos: r.avisos, autorizadas: r.autorizadas, enlace };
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
  return casos.solicitarCambio(await clienteServidor(), d);
}

export async function resolverCambioAccion(
  id: string,
  aprobar: boolean,
  rechazo?: string | null,
  rechazoTexto?: string | null,
  versionActual?: number | null,
): Promise<ResultadoColegiada> {
  return casos.resolverCambio(
    await clienteServidor(),
    id,
    aprobar,
    rechazo,
    rechazoTexto,
    versionActual,
  );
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
    candidatos: (t, pistas) => candidatosAmplios(cliente, t, pistas),
    validar: (codigos) => validarCodigos(cliente, codigos),
  });
}
