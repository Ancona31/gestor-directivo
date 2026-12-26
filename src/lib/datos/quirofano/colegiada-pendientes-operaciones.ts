/**
 * Casos de uso de las cirugías pendientes de programar de la colegiada (E4K, 1121) con el cliente
 * que se reciba: validan la forma, llaman a la base y traducen su error. No conocen Next: las
 * acciones de `src/lib/servidor/quirofano/colegiada-pendientes.ts` les pasan el cliente de la
 * sesión. La unidad, el servicio del hospital y la persona los pone la base (la sesión); un id de
 * otro servicio o de otra unidad es «no existe».
 *
 * Programar una pendiente pasa por la misma lógica que cargar con el formulario corto (fase,
 * tramo, nada se encima); tras el cierre, en sala colegiada, se pide al moderador.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { nombresDelChoque } from "@/lib/datos/quirofano/choque-codigo";
import type { PendienteVista } from "@/lib/dominio/quirofano/choque-pendiente";
import type { Json } from "@/tipos/bd";
import type { VistoYClave } from "./colegiada-enlace";
import { vistoYClaveValidos } from "./mesa/comun";
import {
  misPendientesDeLaBase,
  pendientesDeTodosDeLaBase,
  type MisPendientes,
  type PendienteColegiada,
  type PendientesDeServicio,
  type ServicioDelHospital,
} from "@/lib/dominio/quirofano/colegiada/pendientes";
import {
  avisosDe,
  cortaParaLaBase,
  DATOS,
  faltaComplementoCorta,
  esId,
  fallo,
  instante,
  lugarValido,
  texto,
  version,
  type CirugiaCorta,
  type LugarColegiado,
  type ResultadoColegiada,
} from "./colegiada-tablero-operaciones";

/** Lo que se anota: el formulario corto sin lugar (la duración es la estimada). */
export type DatosPendiente = CirugiaCorta;

const duracionValida = (d: unknown): d is number =>
  Number.isInteger(d) && (d as number) >= 10 && (d as number) <= 960;

/* ── Lecturas ─────────────────────────────────────────────────────────────── */

/** Lo del médico de la colegiada; nulo si la sesión no anota pendientes (no es médico, sin servicio). */
export async function leerMisPendientes(cliente: ClienteSupabase): Promise<MisPendientes | null> {
  const { data, error } = await cliente.schema("app").rpc("colegiada_mis_pendientes");
  if (error) {
    const codigo = codigoDeSqlstate(error.code);
    if (codigo === "sin_permiso" || codigo === "regla") return null;
    throw new Error("No se pudieron leer tus cirugías pendientes.");
  }
  return misPendientesDeLaBase(data);
}

/** Las de todos los servicios, para el moderador (solo consulta); nulo si no modera. */
export async function leerPendientesDeTodos(
  cliente: ClienteSupabase,
): Promise<PendientesDeServicio[] | null> {
  const { data, error } = await cliente.schema("app").rpc("colegiada_pendientes_de_todos");
  if (error) {
    const codigo = codigoDeSqlstate(error.code);
    if (codigo === "sin_permiso" || codigo === "regla") return null;
    throw new Error("No se pudieron leer las cirugías pendientes de los servicios.");
  }
  return pendientesDeTodosDeLaBase(data);
}

/** Lo que el tablero colegiado muestra en su cajón de pendientes, según quién mira. */
export type PendientesDelTablero =
  | { modo: "mias"; servicio: ServicioDelHospital | null; lista: PendienteColegiada[] }
  | { modo: "todos"; grupos: PendientesDeServicio[] };

/**
 * El médico de la colegiada: las de su servicio del hospital; el moderador (que no es médico de la
 * colegiada): las de todos, para consultar. Los demás, nada.
 */
export async function leerPendientesDelTablero(
  cliente: ClienteSupabase,
  quien: { grupo: string; esModerador: boolean },
): Promise<PendientesDelTablero | null> {
  if (quien.grupo === "colegiada_medico") {
    const m = await leerMisPendientes(cliente).catch(() => null);
    return m ? { modo: "mias", servicio: m.servicio, lista: m.pendientes } : null;
  }
  if (quien.esModerador) {
    const g = await leerPendientesDeTodos(cliente).catch(() => null);
    // Sin pendientes en ningún servicio, el moderador no ve el cajón.
    return g?.length ? { modo: "todos", grupos: g } : null;
  }
  return null;
}

/* ── Anotar, editar, quitar, deshacer ────────────────────────────────────── */

export async function anotarPendiente(
  cliente: ClienteSupabase,
  d: { datos: DatosPendiente; clave: string },
): Promise<ResultadoColegiada<{ id: string }>> {
  const corta = cortaParaLaBase(d?.datos);
  if (!corta || !esId(d.clave)) return DATOS;
  const sinComplemento = faltaComplementoCorta(d.datos);
  if (sinComplemento) return { ok: false, mensaje: sinComplemento, codigo: "datos" };
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_anotar_pendiente", { p_datos: corta as never, p_clave: d.clave });
  if (error) return fallo(error);
  return { ok: true, avisos: [], id: String((data as { id?: string } | null)?.id ?? "") };
}

export async function editarPendiente(
  cliente: ClienteSupabase,
  id: string,
  datos: DatosPendiente,
  versionActual?: number | null,
  /** Lo que se tocó, como se veía al abrir (1468). */
  x: VistoYClave<Partial<PendienteVista>> = {},
): Promise<ResultadoColegiada> {
  const corta = cortaParaLaBase(datos);
  if (!esId(id) || !corta || !vistoYClaveValidos(x)) return DATOS;
  const sinComplemento = faltaComplementoCorta(datos);
  if (sinComplemento) return { ok: false, mensaje: sinComplemento, codigo: "datos" };
  const { error } = await cliente.schema("app").rpc("fn_editar_pendiente", {
    p_pendiente: id,
    p_datos: corta as never,
    p_version: version(versionActual),
    p_visto: x.visto as Json | undefined,
    p_clave: x.clave,
  });
  if (!error) return { ok: true, avisos: [] };
  const f = fallo(error);
  return f.choque
    ? {
        ...f,
        nombres: await nombresDelChoque(cliente, f.choque, {
          operacion: { codigo: datos.procedimientoCie9 },
          diagnostico: { codigo: datos.diagnosticoCie10 },
        }),
      }
    : f;
}

export async function quitarPendiente(
  cliente: ClienteSupabase,
  id: string,
  versionActual?: number | null,
  x: VistoYClave<{ cirugia: PendienteVista }> = {},
): Promise<ResultadoColegiada<{ version: number }>> {
  if (!esId(id) || !vistoYClaveValidos(x)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_quitar_pendiente", {
    p_pendiente: id,
    p_version: version(versionActual),
    p_visto: x.visto as Json | undefined,
    p_clave: x.clave,
  });
  if (error) return fallo(error);
  // La versión en que quedó: «Deshacer» solo deshace este guardado.
  return {
    ok: true,
    avisos: [],
    version: Number((data as { version?: number } | null)?.version ?? 0),
  };
}

export async function restaurarPendiente(
  cliente: ClienteSupabase,
  id: string,
  /** La versión en que la dejó el guardado que se deshace. */
  x: VistoYClave<{ quitada: number }> = {},
): Promise<ResultadoColegiada> {
  if (!esId(id) || !vistoYClaveValidos(x)) return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_restaurar_pendiente", {
    p_pendiente: id,
    p_visto: x.visto as Json | undefined,
    p_clave: x.clave,
  });
  return error ? fallo(error) : { ok: true, avisos: [] };
}

/* ── Programar, solicitar, regresar ──────────────────────────────────────── */

export async function programarPendiente(
  cliente: ClienteSupabase,
  d: {
    id: string;
    lugar: LugarColegiado;
    duracionMin: number;
    version?: number | null;
    clave: string;
  },
): Promise<ResultadoColegiada<{ programacionId: string; estado: string }>> {
  if (
    !d ||
    !esId(d.id) ||
    !lugarValido(d.lugar) ||
    !duracionValida(d.duracionMin) ||
    !esId(d.clave)
  )
    return DATOS;
  const t = await instante(cliente, d.lugar);
  if (!t.instante) return fallo(t.error);
  const { data, error } = await cliente.schema("app").rpc("fn_programar_pendiente", {
    p_pendiente: d.id,
    p_sala: d.lugar.salaId,
    p_inicio: t.instante,
    p_duracion_min: d.duracionMin,
    p_version: version(d.version),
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

export async function solicitarPendiente(
  cliente: ClienteSupabase,
  d: { id: string; lugar: LugarColegiado; duracionMin: number; motivo: string; clave: string },
): Promise<ResultadoColegiada<{ id: string }>> {
  const motivo = texto(d?.motivo, 300);
  if (
    !d ||
    !esId(d.id) ||
    !lugarValido(d.lugar) ||
    !duracionValida(d.duracionMin) ||
    !esId(d.clave)
  )
    return DATOS;
  if (!motivo) return { ok: false, mensaje: "Escribe el motivo.", codigo: "datos" };
  const t = await instante(cliente, d.lugar);
  if (!t.instante) return fallo(t.error);
  const { data, error } = await cliente.schema("app").rpc("fn_solicitar_pendiente", {
    p_pendiente: d.id,
    p_sala: d.lugar.salaId,
    p_inicio: t.instante,
    p_duracion_min: d.duracionMin,
    p_motivo: motivo,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [], id: String((data as { id?: string } | null)?.id ?? "") };
}

export async function regresarAPendientes(
  cliente: ClienteSupabase,
  programacionId: string,
  versionActual?: number | null,
): Promise<ResultadoColegiada<{ pendienteId: string }>> {
  if (!esId(programacionId)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_regresar_a_pendientes", {
    p_programacion: programacionId,
    p_version: version(versionActual),
  });
  if (error) return fallo(error);
  return {
    ok: true,
    avisos: [],
    pendienteId: String((data as { pendiente_id?: string } | null)?.pendiente_id ?? ""),
  };
}
