/**
 * Escrituras de «Mi servicio» por bloques (1202–1205) con el cliente que se reciba: validan la forma,
 * llaman a la base y traducen su error. No conocen Next: las acciones de
 * `src/lib/servidor/quirofano/mi-servicio/` les pasan el cliente de la sesión. Quién puede (jefe o
 * suplente del servicio dueño de la sala propia), la cadena, la suma, las reglas de Piso, la fase de la
 * junta y «el primero gana» los decide la base con la sesión (nunca del llamador).
 *
 * Todas devuelven `ResultadoMs`: `{ ok: true, avisos, … }` o `{ ok: false, mensaje, codigo }`. El
 * código sale de la pista de la base: «festivo», «sin_protocolo» y «labs_alterados» piden confirmar
 * (la pantalla vuelve a llamar con `festivoOk` / `sinProtocolo`); «procedimiento» y «diagnostico» piden
 * el código en el mismo paso.
 */
import { esTipoSangre } from "@/lib/dominio/quirofano/sangre";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { Choque, Visto } from "@/lib/dominio/guardado";
import { leerReemplazo, type Antes, type Reemplazo } from "@/lib/dominio/quirofano/lugar";
import type { EspacioAntes } from "@/lib/dominio/quirofano/mi-servicio/deshacer";
import { vistoValido, type DatosFicha } from "@/lib/dominio/quirofano/mi-servicio/datos-ficha";
import { ordenVistoValido, type OrdenVisto } from "@/lib/dominio/quirofano/mi-servicio/cola";
import type { Json } from "@/tipos/bd";
import type { CierreVisto } from "@/lib/dominio/quirofano/mesa/choque-sala";
import type { Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import type { CodigoMs, LugarMs, ResultadoMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import {
  avisosDe,
  DATOS,
  enteroEntre,
  esFecha,
  esId,
  esTurno,
  fallo,
  version,
  vistoYClaveValidos,
} from "../mesa/comun";

/** Pistas de la base con código propio en Mi servicio. */
const POR_PISTA: Partial<Record<string, CodigoMs>> = {
  no_propia: "no_propia",
  cerrada: "cerrada",
  pasado: "pasado",
  prestado: "prestado",
  tomado: "tomado",
  junta: "junta",
  no_vacio: "no_vacio",
  festivo: "festivo",
  protocolo: "protocolo",
  sin_protocolo: "sin_protocolo",
  labs_alterados: "labs_alterados",
  material: "material",
  procedimiento: "procedimiento",
  diagnostico: "diagnostico",
};

export function falloMs(
  error: { code?: string; message?: string; hint?: string; details?: string } | null,
): {
  ok: false;
  mensaje: string;
  codigo: CodigoMs | null;
  pista: string | null;
  choque?: Choque;
} {
  const f = fallo(error);
  const propio = f.pista ? POR_PISTA[f.pista] : undefined;
  return propio ? { ...f, codigo: propio } : f;
}

const lugarValido = (l: LugarMs | null | undefined): l is LugarMs =>
  !!l &&
  esId(l.salaId) &&
  esFecha(l.fecha) &&
  esTurno(l.turno) &&
  (l.completo === true || enteroEntre(l.espacio, 1, 24));

/** Lo que devuelve la base al colocar (programar, mover, duración): la programación y su lugar. */
export interface ColocadaMs {
  programacionId: string;
  cirugiaId: string | null;
  version: number;
  inicio: string;
  fin: string;
  salaId: string;
  fecha: string;
  turno: Turno;
  espacio: number | null;
  turnoCompleto: boolean;
  colocadaEn: string | null;
  estadoPaciente: string | null;
  repetido: boolean;
  /** Qué reemplazó este guardado y cómo quedó, para deshacerlo. */
  reemplazo: Reemplazo;
}

function colocada(d: unknown): ColocadaMs {
  const x = (d ?? {}) as Record<string, unknown>;
  return {
    programacionId: String(x.programacion_id ?? ""),
    cirugiaId: typeof x.cirugia_id === "string" ? x.cirugia_id : null,
    version: Number(x.version ?? 0),
    inicio: String(x.inicio ?? ""),
    fin: String(x.fin ?? ""),
    salaId: String(x.sala_id ?? ""),
    fecha: String(x.fecha ?? ""),
    turno: (x.turno as Turno) ?? "matutino",
    espacio: typeof x.espacio === "number" ? x.espacio : null,
    turnoCompleto: x.turno_completo === true,
    colocadaEn: typeof x.colocada_en === "string" ? x.colocada_en : null,
    estadoPaciente: typeof x.estado_paciente === "string" ? x.estado_paciente : null,
    repetido: x.repetido === true,
    reemplazo: leerReemplazo(d),
  };
}

/** Sin pisar lo de otra persona (1452): lo que se veía, la clave contra repetidos y, al deshacer, lo reemplazado. */
interface SinPisar {
  visto?: Visto<object>;
  clave?: string;
}
type ConDeshacer = SinPisar & { deshacer?: Antes | null };
const sinPisarBd = (d: ConDeshacer) => ({
  p_visto: d.visto as Json | undefined,
  p_clave: d.clave,
  // Solo al deshacer: la base lo revisa entero.
  p_deshacer: (d.deshacer ?? undefined) as Json | undefined,
});

export interface CodigosMs {
  procedimientoCie9?: string;
  procedimientoTexto?: string;
  diagnosticoCie10?: string;
  diagnosticoTexto?: string;
}

const codigosBd = (c?: CodigosMs | null) =>
  c
    ? {
        procedimiento_cie9: c.procedimientoCie9 ?? null,
        procedimiento_texto: c.procedimientoTexto ?? null,
        diagnostico_cie10: c.diagnosticoCie10 ?? null,
        diagnostico_texto: c.diagnosticoTexto ?? null,
      }
    : undefined;

const textoOpcional = (v: unknown, max: number): v is string | undefined =>
  v === undefined || (typeof v === "string" && v.length <= max);

/** Programar una cirugía de la cola en un espacio (o el turno completo) de una sala propia. */
export async function programar(
  cliente: ClienteSupabase,
  d: {
    ref: { tipo: "estancia" | "cirugia"; id: string };
    lugar: LugarMs;
    duracionMin?: number;
    cirujanoId?: string;
    sangre?: { paquetes: number; tipo?: string } | null;
    notas?: string;
    sinProtocolo?: boolean;
    festivoOk?: boolean;
    codigos?: CodigosMs;
  } & ConDeshacer,
): Promise<ResultadoMs<ColocadaMs>> {
  if (
    !d ||
    !d.ref ||
    !["estancia", "cirugia"].includes(d.ref.tipo) ||
    !esId(d.ref.id) ||
    !lugarValido(d.lugar) ||
    (d.duracionMin !== undefined && !enteroEntre(d.duracionMin, 10, 960)) ||
    (d.cirujanoId !== undefined && !esId(d.cirujanoId)) ||
    !vistoYClaveValidos(d) ||
    !textoOpcional(d.notas, 500)
  )
    return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: d.ref.tipo,
    p_ref_id: d.ref.id,
    p_sala: d.lugar.salaId,
    p_fecha: d.lugar.fecha,
    p_turno: d.lugar.turno,
    p_espacio: d.lugar.completo ? 1 : d.lugar.espacio,
    p_completo: d.lugar.completo === true,
    p_duracion_min: d.duracionMin,
    p_cirujano: d.cirujanoId,
    p_sangre: d.sangre ?? undefined,
    p_notas: d.notas,
    p_sin_protocolo: d.sinProtocolo === true,
    p_festivo_ok: d.festivoOk === true,
    p_codigos: codigosBd(d.codigos),
    ...sinPisarBd(d),
  });
  if (error) return falloMs(error);
  return { ok: true, avisos: avisosDe(data), ...colocada(data) };
}

/** Mover a otro espacio, turno, día o sala propia (deja la hora fija y renueva «colocada»). */
export async function mover(
  cliente: ClienteSupabase,
  d: {
    programacionId: string;
    version?: number;
    lugar: LugarMs;
    festivoOk?: boolean;
  } & ConDeshacer,
): Promise<ResultadoMs<ColocadaMs>> {
  if (!d || !esId(d.programacionId) || !lugarValido(d.lugar) || !vistoYClaveValidos(d))
    return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_mover", {
    p_programacion: d.programacionId,
    // Sin versión: null explícito (la base no la revisa); la firma no tiene valor por omisión.
    p_version: (version(d.version) ?? null) as number,
    p_sala: d.lugar.salaId,
    p_fecha: d.lugar.fecha,
    p_turno: d.lugar.turno,
    p_espacio: d.lugar.completo ? 1 : d.lugar.espacio,
    p_completo: d.lugar.completo === true,
    p_festivo_ok: d.festivoOk === true,
    ...sinPisarBd(d),
  });
  if (error) return falloMs(error);
  return { ok: true, avisos: avisosDe(data), ...colocada(data) };
}

export interface TurnoOrdenado {
  lote: string;
  /** false: ya estaba en ese orden. */
  cambio: boolean;
  /** Dónde estaba cada una: se manda de vuelta al deshacer. */
  espacios: EspacioAntes[] | null;
  turno: {
    programacionId: string;
    espacio: number;
    inicio: string;
    fin: string;
    version: number;
    horaFija: boolean;
  }[];
}

/** Reordenar un turno: `orden` con TODAS las del servicio en ese turno, en su orden final. */
export async function ordenarTurno(
  cliente: ClienteSupabase,
  d: {
    salaId: string;
    fecha: string;
    turno: Turno;
    orden: string[];
    arrastrada?: string;
    versiones?: Record<string, number>;
    /** Al deshacer: el espacio exacto (y la hora fija) que tenía cada una. */
    espacios?: EspacioAntes[] | null;
  } & SinPisar,
): Promise<ResultadoMs<TurnoOrdenado>> {
  if (
    !d ||
    !esId(d.salaId) ||
    !esFecha(d.fecha) ||
    !esTurno(d.turno) ||
    !Array.isArray(d.orden) ||
    d.orden.length === 0 ||
    d.orden.length > 24 ||
    !d.orden.every(esId) ||
    (d.arrastrada !== undefined && !d.orden.includes(d.arrastrada)) ||
    !vistoYClaveValidos(d)
  )
    return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_ordenar_turno", {
    p_sala: d.salaId,
    p_fecha: d.fecha,
    p_turno: d.turno,
    p_orden: d.orden.map((id) => {
      const antes = d.espacios?.find((e) => e.id === id);
      return antes ? { ...antes } : id === d.arrastrada ? { id, arrastrada: true } : id;
    }) as Json,
    p_version: d.versiones,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return falloMs(error);
  const x = (data ?? {}) as {
    lote?: string;
    cambio?: boolean;
    antes?: EspacioAntes[];
    turno?: Record<string, unknown>[];
  };
  return {
    ok: true,
    avisos: [],
    lote: String(x.lote ?? ""),
    cambio: x.cambio !== false,
    espacios: Array.isArray(x.antes) ? x.antes : null,
    turno: (x.turno ?? []).map((t) => ({
      programacionId: String(t.programacion_id ?? ""),
      espacio: Number(t.espacio ?? 0),
      inicio: String(t.inicio ?? ""),
      fin: String(t.fin ?? ""),
      version: Number(t.version ?? 0),
      horaFija: t.hora_fija === true,
    })),
  };
}

/** Desprogramar (vuelve a la cola; solo de mañana en adelante). */
export async function desprogramar(
  cliente: ClienteSupabase,
  d: { programacionId: string; version?: number } & ConDeshacer,
): Promise<
  ResultadoMs<{
    programacionId: string;
    cirugiaId: string | null;
    estadoPaciente: string | null;
    /** Volvió a «Suspendidas»: se le quitó el lugar con el que se reprogramó (1455). */
    suspendida: boolean;
    reemplazo: Reemplazo;
  }>
> {
  if (!d || !esId(d.programacionId) || !vistoYClaveValidos(d)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_desprogramar", {
    p_programacion: d.programacionId,
    p_version: version(d.version) as number,
    ...sinPisarBd(d),
  });
  if (error) return falloMs(error);
  const x = (data ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    avisos: [],
    reemplazo: leerReemplazo(data),
    programacionId: String(x.programacion_id ?? ""),
    cirugiaId: typeof x.cirugia_id === "string" ? x.cirugia_id : null,
    estadoPaciente: typeof x.estado_paciente === "string" ? x.estado_paciente : null,
    suspendida: x.suspendida === true,
  };
}

/** Tiempo de sala (duración) de una programada; sin pasarse del fin aprovechable. */
export async function cambiarDuracion(
  cliente: ClienteSupabase,
  d: { programacionId: string; version?: number; duracionMin: number } & SinPisar,
): Promise<ResultadoMs<ColocadaMs>> {
  if (
    !d ||
    !esId(d.programacionId) ||
    !enteroEntre(d.duracionMin, 10, 960) ||
    !vistoYClaveValidos(d)
  )
    return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_duracion", {
    p_programacion: d.programacionId,
    p_version: (version(d.version) ?? null) as number,
    p_duracion_min: d.duracionMin,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return falloMs(error);
  return { ok: true, avisos: avisosDe(data), ...colocada(data) };
}

/**
 * Cirujano, sangre y notas de una programada. Van los tres (lo vacío se quita) y, en `visto`, cómo estaban al abrir
 * los que la persona tocó: con el módulo protegido solo se guardan esos, y si otra ya cambió uno, `choque` lo dice.
 */
export async function guardarDatos(
  cliente: ClienteSupabase,
  d: {
    programacionId: string;
    version?: number;
    cirujanoId: string | null;
    sangre: { paquetes: number; tipo: string } | null;
    notas: string;
    visto?: Visto<Partial<DatosFicha>>;
    clave?: string;
  },
): Promise<ResultadoMs<ColocadaMs>> {
  if (
    !d ||
    !esId(d.programacionId) ||
    (d.visto !== undefined && !vistoValido(d.visto)) ||
    (d.clave !== undefined && !esId(d.clave)) ||
    (d.cirujanoId !== null && !esId(d.cirujanoId)) ||
    (d.sangre !== null &&
      (!enteroEntre(d.sangre?.paquetes, 1, 10) || !esTipoSangre(String(d.sangre?.tipo)))) ||
    !textoOpcional(d.notas, 500)
  )
    return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_datos", {
    p_programacion: d.programacionId,
    p_version: (version(d.version) ?? null) as number,
    p_cirujano: d.cirujanoId ?? undefined,
    p_sangre: d.sangre ? { paquetes: d.sangre.paquetes, tipo: d.sangre.tipo } : undefined,
    p_notas: d.notas,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return falloMs(error);
  return { ok: true, avisos: avisosDe(data), ...colocada(data) };
}

/** Reprogramar una suspendida (sin recapturar) en un espacio de la sala propia. */
export async function reprogramar(
  cliente: ClienteSupabase,
  d: {
    cirugiaId: string;
    lugar: LugarMs;
    duracionMin?: number;
    sinProtocolo?: boolean;
    festivoOk?: boolean;
  } & SinPisar,
): Promise<ResultadoMs<ColocadaMs>> {
  if (
    !d ||
    !esId(d.cirugiaId) ||
    !lugarValido(d.lugar) ||
    (d.duracionMin !== undefined && !enteroEntre(d.duracionMin, 10, 960)) ||
    !vistoYClaveValidos(d)
  )
    return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_reprogramar", {
    p_cirugia: d.cirugiaId,
    p_sala: d.lugar.salaId,
    p_fecha: d.lugar.fecha,
    p_turno: d.lugar.turno,
    p_espacio: d.lugar.completo ? 1 : d.lugar.espacio,
    p_completo: d.lugar.completo === true,
    p_duracion_min: d.duracionMin,
    p_clave: d.clave,
    p_sin_protocolo: d.sinProtocolo === true,
    p_festivo_ok: d.festivoOk === true,
    p_visto: d.visto as Json | undefined,
  });
  if (error) return falloMs(error);
  return { ok: true, avisos: avisosDe(data), ...colocada(data) };
}

export interface PrestamoHecho {
  prestamoId: string;
  version: number;
  espacio: number;
  turnoCompleto: boolean;
  repetido: boolean;
  /** false: ya estaba así. */
  cambio: boolean;
}
const prestamoHecho = (data: unknown): PrestamoHecho => {
  const x = (data ?? {}) as Record<string, unknown>;
  return {
    prestamoId: String(x.prestamo_id ?? ""),
    version: Number(x.version ?? 0),
    espacio: Number(x.espacio ?? 0),
    turnoCompleto: x.turno_completo === true,
    repetido: x.repetido === true,
    cambio: x.cambio !== false,
  };
};

/** Prestar a la mesa ese espacio (o el turno completo vacío). */
export async function prestar(
  cliente: ClienteSupabase,
  d: {
    salaId: string;
    fecha: string;
    turno: Turno;
    /** Sin él (una pantalla abierta con la versión de antes), el último libre. */
    espacio?: number;
    completo?: boolean;
  } & SinPisar,
): Promise<ResultadoMs<PrestamoHecho>> {
  if (
    !d ||
    !esId(d.salaId) ||
    !esFecha(d.fecha) ||
    !esTurno(d.turno) ||
    (d.espacio !== undefined && !Number.isInteger(d.espacio)) ||
    !vistoYClaveValidos(d)
  )
    return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_prestar", {
    p_sala: d.salaId,
    p_fecha: d.fecha,
    p_turno: d.turno,
    p_completo: d.completo === true,
    p_clave: d.clave,
    p_espacio: d.espacio,
    p_visto: d.visto as Json | undefined,
  });
  if (error) return falloMs(error);
  return { ok: true, avisos: [], ...prestamoHecho(data) };
}

/** Recuperar un préstamo que nadie ha tomado (no durante la junta abierta). */
export async function recuperar(
  cliente: ClienteSupabase,
  d: { prestamoId: string; version?: number } & SinPisar,
): Promise<ResultadoMs<PrestamoHecho>> {
  if (!d || !esId(d.prestamoId) || !vistoYClaveValidos(d)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_recuperar", {
    p_prestamo: d.prestamoId,
    p_version: version(d.version) as number,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return falloMs(error);
  return { ok: true, avisos: [], ...prestamoHecho(data) };
}

/** «Ofrecer los espacios libres» de una sala propia. */
export async function ofrecer(
  cliente: ClienteSupabase,
  d: {
    salaId: string;
    ofrecer: boolean;
    version?: number;
    visto?: Visto<{ ofrece: boolean }>;
    clave?: string;
  },
): Promise<ResultadoMs<{ ofreceLibres: boolean; version: number }>> {
  if (!d || !esId(d.salaId) || typeof d.ofrecer !== "boolean" || !vistoYClaveValidos(d))
    return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_ofrecer", {
    p_sala: d.salaId,
    p_ofrecer: d.ofrecer,
    p_version: version(d.version) as number,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return falloMs(error);
  const x = (data ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    avisos: [],
    ofreceLibres: x.ofreceLibres === true,
    version: Number(x.version ?? 0),
  };
}

/** «Cerrar por fecha»: el día completo (sin turno) o un turno; se niega con cirugías vivas. */
export async function cerrarFecha(
  cliente: ClienteSupabase,
  d: {
    salaId: string;
    fecha: string;
    turno?: Turno | null;
    motivo?: string;
    /** Cómo se veía esa fecha: sin cerrar, o con qué motivo (1427). */
    visto?: Visto<CierreVisto>;
    clave?: string;
  },
): Promise<ResultadoMs<{ excepcionId: string; version: number; repetido: boolean }>> {
  if (
    !d ||
    !esId(d.salaId) ||
    !esFecha(d.fecha) ||
    (d.turno != null && !esTurno(d.turno)) ||
    !textoOpcional(d.motivo, 200) ||
    !vistoYClaveValidos(d)
  )
    return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_cerrar_fecha", {
    p_sala: d.salaId,
    p_fecha: d.fecha,
    p_turno: d.turno ?? undefined,
    p_motivo: d.motivo,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return falloMs(error);
  const x = (data ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    avisos: [],
    excepcionId: String(x.excepcion_id ?? ""),
    version: Number(x.version ?? 0),
    repetido: x.repetido === true,
  };
}

/**
 * Quitar un cierre por fecha (se anula; nada se borra). `motivo`: el que tenía en la base, para «Deshacer»; `cambio` false
 * si otra persona ya lo había quitado.
 */
export async function quitarCierre(
  cliente: ClienteSupabase,
  d: { excepcionId: string; version?: number; visto?: Visto<CierreVisto>; clave?: string },
): Promise<ResultadoMs<{ excepcionId: string; cambio: boolean; motivo: string | null }>> {
  if (!d || !esId(d.excepcionId) || !vistoYClaveValidos(d)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_ms_quitar_cierre", {
    p_excepcion: d.excepcionId,
    p_version: version(d.version) as number,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return falloMs(error);
  const x = (data ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    avisos: [],
    excepcionId: String(x.excepcion_id ?? ""),
    cambio: x.cambio === true,
    motivo: typeof x.motivo === "string" ? x.motivo : null,
  };
}

/** El acomodo a mano de una cola (ids en su orden; vacío = volver al sugerido). */
export async function ordenarCola(
  cliente: ClienteSupabase,
  d: {
    cola: "piso" | "externa";
    ids: string[];
    /** Cómo se veía al moverla (1363). */
    visto?: Visto<OrdenVisto>;
    clave?: string;
  },
): Promise<ResultadoMs> {
  const ids = d?.ids;
  if (
    (d?.cola !== "piso" && d?.cola !== "externa") ||
    !Array.isArray(ids) ||
    ids.length > 500 ||
    !ids.every(esId) ||
    new Set(ids).size !== ids.length ||
    (d.visto !== undefined && !ordenVistoValido(d.visto)) ||
    (d.clave !== undefined && !esId(d.clave))
  )
    return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_ordenar_cola", {
    p_cola: d.cola,
    p_ids: ids,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  return error ? falloMs(error) : { ok: true, avisos: [] };
}
