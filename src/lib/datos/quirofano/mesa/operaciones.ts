/**
 * Escrituras de la mesa de la colegiada (1152–1156) con el cliente que se reciba: validan la forma,
 * llaman a la base y traducen su error. No conocen Next: las acciones de
 * `src/lib/servidor/quirofano/mesa/` les pasan el cliente de la sesión y hacen el refresco. Quién
 * puede cada cosa, la fase, el protocolo, la suma y «el primero gana» los decide la base con la
 * unidad y la persona de la sesión (nunca del llamador).
 *
 * Todas devuelven `ResultadoMesa`: `{ ok: true, avisos, … }` o `{ ok: false, mensaje, codigo }`,
 * con `codigo` «ocupado», «no_cabe» o «confirmar_forzar» cuando la base lo dice (la pantalla
 * pide confirmar y vuelve a llamar con `forzar`).
 */
import type { Json } from "@/tipos/bd";
import type { Visto } from "@/lib/dominio/guardado";
import {
  leerReemplazo,
  type Antes,
  type LugarBd,
  type LugarVisto,
  type Reemplazo,
} from "@/lib/dominio/quirofano/lugar";
import { nombresDelChoque } from "@/lib/datos/quirofano/choque-codigo";
import { codigosVistosValidos, type CodigosVistos } from "@/lib/dominio/quirofano/choque-codigo";
import type { ServicioVisto } from "@/lib/dominio/quirofano/choque-servicio";
import type {
  CompromisoVisto,
  EstadoCompromiso,
} from "@/lib/dominio/quirofano/mesa/choque-compromiso";
import type { HorarioVisto, ReglasVistas } from "@/lib/dominio/quirofano/mesa/choque-horario";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type {
  Aceptacion,
  AccionPorAutorizar,
  EstadoLugar,
  HorarioTurno,
  Jornada,
  OrigenLugar,
  RefCirugia,
  ResultadoMesa,
  Turno,
} from "@/lib/dominio/quirofano/mesa/tipos";
import {
  avisosDe,
  DATOS,
  enteroEntre,
  esFecha,
  esId,
  esRef,
  esTurno,
  fallo,
  version,
  vistoYClaveValidos,
} from "./comun";

/** Un lugar de la mesa: sala, día quirúrgico, turno y espacio (o el turno completo). */
export interface LugarMesa {
  salaId: string;
  fecha: string;
  turno: Turno;
  espacio: number | null;
  completo?: boolean;
}

export interface Colocada {
  programacionId: string;
  version: number;
  estado: "propuesta" | "programada";
  origen: OrigenLugar;
  autorizacion: "por_autorizar" | "autorizada" | null;
  aceptacion: Aceptacion | null;
  inicio: string;
  fin: string;
  forzada: boolean;
  porAutorizar: boolean;
  /** Qué reemplazó este guardado y cómo quedó, para deshacerlo. */
  reemplazo: Reemplazo;
}

const lugarValido = (l: LugarMesa | null | undefined): l is LugarMesa =>
  !!l &&
  esId(l.salaId) &&
  esFecha(l.fecha) &&
  esTurno(l.turno) &&
  (l.completo === true || enteroEntre(l.espacio, 1, 24));

function colocada(d: unknown): Colocada {
  const x = (d ?? {}) as Record<string, unknown>;
  return {
    programacionId: String(x.programacion_id ?? ""),
    version: Number(x.version ?? 0),
    estado: x.estado === "programada" ? "programada" : "propuesta",
    origen: (x.origen as OrigenLugar) ?? "apartado",
    autorizacion: (x.autorizacion as Colocada["autorizacion"]) ?? null,
    aceptacion: (x.aceptacion as Aceptacion | null) ?? null,
    inicio: String(x.inicio ?? ""),
    fin: String(x.fin ?? ""),
    forzada: x.forzada === true,
    porAutorizar: x.por_autorizar === true || x.autorizacion === "por_autorizar",
    reemplazo: leerReemplazo(d),
  };
}

/** Sin pisar lo de otra persona (1453): lo que se veía, la clave contra repetidos y, al deshacer, lo reemplazado. */
interface SinPisar {
  visto?: Visto<object>;
  clave?: string;
}
type ConDeshacer = SinPisar & { deshacer?: Antes | null };
const sinPisarBd = (d: SinPisar) => ({ p_visto: d.visto as Json | undefined, p_clave: d.clave });
const deshacerBd = (d: ConDeshacer) => ({
  ...sinPisarBd(d),
  p_deshacer: (d.deshacer ?? undefined) as Json | undefined,
});

/** El estado que se pinta en la mesa para lo que acaba de quedar. */
export function estadoLugarDe(c: Colocada): EstadoLugar {
  if (c.autorizacion === "por_autorizar") return "por_autorizar";
  if (c.estado === "programada") return "confirmado";
  return c.origen === "junta" ? "propuesto" : "apartado";
}

// ── Apartar, mover, liberar, duración ─────────────────────────────────────────

export async function apartar(
  cliente: ClienteSupabase,
  d: {
    ref: RefCirugia;
    lugar: LugarMesa;
    duracionMin?: number | null;
    forzar?: boolean;
  } & ConDeshacer,
): Promise<ResultadoMesa<{ colocada: Colocada }>> {
  if (!esRef(d?.ref) || !lugarValido(d.lugar)) return DATOS;
  if (d.duracionMin != null && !enteroEntre(d.duracionMin, 10, 960)) return DATOS;
  if (!vistoYClaveValidos(d)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_apartar", {
    p_ref_tipo: d.ref.tipo,
    p_ref_id: d.ref.id,
    p_sala: d.lugar.salaId,
    p_fecha: d.lugar.fecha,
    p_turno: d.lugar.turno,
    p_espacio: (d.lugar.completo ? 1 : d.lugar.espacio) as number,
    p_completo: d.lugar.completo === true,
    p_duracion_min: d.duracionMin ?? undefined,
    p_forzar: d.forzar === true,
    ...deshacerBd(d),
  });
  if (error) return fallo(error);
  return { ok: true, avisos: avisosDe(data), colocada: colocada(data) };
}

/** «Enviar» de «Proponer espacios» (moderador): todo o nada, nunca forzado. */
export async function apartarLote(
  cliente: ClienteSupabase,
  d: {
    items: {
      ref: RefCirugia;
      lugar: LugarMesa;
      duracionMin: number;
      /** Dónde se veía (null: en la cola). */
      visto?: { lugar: LugarBd | null };
    }[];
    clave?: string;
  },
): Promise<ResultadoMesa<{ colocadas: Colocada[] }>> {
  const items = d?.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > 200) return DATOS;
  if (
    items.some(
      (i) => !esRef(i?.ref) || !lugarValido(i.lugar) || !enteroEntre(i.duracionMin, 10, 960),
    )
  )
    return DATOS;
  if (d.clave !== undefined && !esId(d.clave)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_apartar_lote", {
    p_items: items.map((i) => ({
      ref_tipo: i.ref.tipo,
      ref_id: i.ref.id,
      sala_id: i.lugar.salaId,
      fecha: i.lugar.fecha,
      turno: i.lugar.turno,
      espacio: i.lugar.completo ? 1 : i.lugar.espacio,
      completo: i.lugar.completo === true,
      duracion_min: i.duracionMin,
      ...(i.visto ? { visto: { lugar: i.visto.lugar } } : {}),
    })) as unknown as Json,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  const lista = (data as { programaciones?: unknown[] } | null)?.programaciones ?? [];
  // El mismo aviso de varias se dice una vez.
  return {
    ok: true,
    avisos: [...new Set(lista.flatMap((x) => avisosDe(x)))],
    colocadas: lista.map(colocada),
  };
}

export async function mover(
  cliente: ClienteSupabase,
  d: {
    programacionId: string;
    version: number;
    lugar: LugarMesa;
    forzar?: boolean;
  } & ConDeshacer,
): Promise<ResultadoMesa<{ colocada: Colocada }>> {
  if (
    !esId(d?.programacionId) ||
    !lugarValido(d.lugar) ||
    version(d.version) === undefined ||
    !vistoYClaveValidos(d)
  )
    return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_mover", {
    p_programacion: d.programacionId,
    p_version: d.version,
    p_sala: d.lugar.salaId,
    p_fecha: d.lugar.fecha,
    p_turno: d.lugar.turno,
    p_espacio: (d.lugar.completo ? 1 : d.lugar.espacio) as number,
    p_completo: d.lugar.completo === true,
    p_forzar: d.forzar === true,
    ...deshacerBd(d),
  });
  if (error) return fallo(error);
  return { ok: true, avisos: avisosDe(data), colocada: colocada(data) };
}

export async function liberar(
  cliente: ClienteSupabase,
  d: { programacionId: string; version?: number } & ConDeshacer,
): Promise<
  ResultadoMesa<{
    liberada: boolean;
    porAutorizar: boolean;
    /** Volvió a suspendida: se le quitó el lugar con el que se reprogramó (1455). */
    suspendida: boolean;
    /** Si volvió a suspendida, con qué se vuelve a apartar: esa cirugía, no su estancia. */
    ref: RefCirugia | null;
    reemplazo: Reemplazo;
  }>
> {
  if (!esId(d?.programacionId) || !vistoYClaveValidos(d)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_liberar", {
    p_programacion: d.programacionId,
    p_version: version(d.version),
    ...deshacerBd(d),
  });
  if (error) return fallo(error);
  const x = (data ?? {}) as {
    liberada?: boolean;
    por_autorizar?: boolean;
    suspendida?: boolean;
    ref?: RefCirugia | null;
  };
  return {
    ok: true,
    avisos: [],
    liberada: x.liberada === true,
    porAutorizar: x.por_autorizar === true,
    suspendida: x.suspendida === true,
    ref: x.ref ?? null,
    reemplazo: leerReemplazo(data),
  };
}

export async function cambiarDuracion(
  cliente: ClienteSupabase,
  d: {
    programacionId: string;
    version: number;
    duracionMin: number;
    forzar?: boolean;
  } & SinPisar,
): Promise<ResultadoMesa<{ colocada: Colocada }>> {
  if (
    !esId(d?.programacionId) ||
    version(d.version) === undefined ||
    !enteroEntre(d.duracionMin, 10, 960) ||
    !vistoYClaveValidos(d)
  )
    return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_duracion", {
    p_programacion: d.programacionId,
    p_version: d.version,
    p_duracion_min: d.duracionMin,
    p_forzar: d.forzar === true,
    ...sinPisarBd(d),
  });
  if (error) return fallo(error);
  return { ok: true, avisos: avisosDe(data), colocada: colocada(data) };
}

// ── Junta: propuestas, desacuerdo, «no listo», pedir lugar ────────────────────

export async function responderPropuesta(
  cliente: ClienteSupabase,
  d: { programacionId: string; acepta: boolean },
): Promise<ResultadoMesa<{ aceptacion: Aceptacion }>> {
  if (!esId(d?.programacionId) || typeof d.acepta !== "boolean") return DATOS;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_mesa_responder_propuesta", { p_programacion: d.programacionId, p_acepta: d.acepta });
  if (error) return fallo(error);
  return {
    ok: true,
    avisos: [],
    aceptacion: (data as { aceptacion?: Aceptacion } | null)?.aceptacion ?? "aceptada",
  };
}

export async function decidirDesacuerdo(
  cliente: ClienteSupabase,
  d: { programacionId: string; texto?: string },
): Promise<ResultadoMesa> {
  if (!esId(d?.programacionId)) return DATOS;
  const texto = typeof d.texto === "string" ? d.texto.trim().slice(0, 300) : undefined;
  const { error } = await cliente
    .schema("app")
    .rpc("fn_mesa_decidir", { p_programacion: d.programacionId, p_texto: texto || undefined });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

export async function decidirNoListo(
  cliente: ClienteSupabase,
  d: {
    programacionId: string;
    decision: "se_queda" | "cambiar" | "liberar";
    otra?: RefCirugia;
    /** El lugar que se veía: si ya la movieron, no se decide sobre el nuevo. */
    visto?: Visto<LugarVisto>;
  },
): Promise<ResultadoMesa<{ nuevaProgramacionId: string | null }>> {
  if (!esId(d?.programacionId) || !["se_queda", "cambiar", "liberar"].includes(d.decision))
    return DATOS;
  if (d.decision === "cambiar" && !esRef(d.otra)) return DATOS;
  if (!vistoYClaveValidos(d)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_no_listo", {
    p_programacion: d.programacionId,
    p_decision: d.decision,
    p_ref_tipo: d.otra?.tipo,
    p_ref_id: d.otra?.id,
    p_visto: d.visto as Json | undefined,
  });
  if (error) return fallo(error);
  const nueva =
    (data as { nueva?: { programacion_id?: string } } | null)?.nueva?.programacion_id ?? null;
  return { ok: true, avisos: [], nuevaProgramacionId: nueva };
}

export async function pedirLugar(
  cliente: ClienteSupabase,
  d: { programacionId: string; ref: RefCirugia; clave?: string },
): Promise<ResultadoMesa<{ peticionId: string; destinoTexto: string | null }>> {
  if (!esId(d?.programacionId) || !esRef(d.ref)) return DATOS;
  if (d.clave !== undefined && !esId(d.clave)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_pedir_lugar", {
    p_programacion: d.programacionId,
    p_ref_tipo: d.ref.tipo,
    p_ref_id: d.ref.id,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  const x = (data ?? {}) as { peticion_id?: string; destino_texto?: string | null };
  return {
    ok: true,
    avisos: [],
    peticionId: String(x.peticion_id ?? ""),
    destinoTexto: x.destino_texto ?? null,
  };
}

export async function responderPeticion(
  cliente: ClienteSupabase,
  d: { peticionId: string; acepta: boolean },
): Promise<ResultadoMesa<{ estado: string; aviso: string | null }>> {
  if (!esId(d?.peticionId) || typeof d.acepta !== "boolean") return DATOS;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_mesa_responder_peticion", { p_peticion: d.peticionId, p_acepta: d.acepta });
  if (error) return fallo(error);
  const x = (data ?? {}) as { estado?: string; aviso?: string | null };
  return {
    ok: true,
    avisos: x.aviso ? [x.aviso] : [],
    estado: x.estado ?? "",
    aviso: x.aviso ?? null,
  };
}

// ── Extemporáneo ──────────────────────────────────────────────────────────────

export const MOTIVOS_NO_AUTORIZAR = [
  "sin_hueco",
  "afecta_otro_servicio",
  "falta_material",
  "otro",
] as const;
export type MotivoNoAutorizar = (typeof MOTIVOS_NO_AUTORIZAR)[number];

export async function autorizar(
  cliente: ClienteSupabase,
  d: { solicitudId: string; autorizar: boolean; motivo?: MotivoNoAutorizar },
): Promise<ResultadoMesa<{ estado: string; accion?: AccionPorAutorizar }>> {
  if (!esId(d?.solicitudId) || typeof d.autorizar !== "boolean") return DATOS;
  if (d.motivo !== undefined && !MOTIVOS_NO_AUTORIZAR.includes(d.motivo)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_autorizar", {
    p_solicitud: d.solicitudId,
    p_autorizar: d.autorizar,
    p_rechazo: d.autorizar ? undefined : d.motivo,
  });
  if (error) return fallo(error);
  return {
    ok: true,
    avisos: [],
    estado: String((data as { estado?: string } | null)?.estado ?? ""),
  };
}

// ── Requisitos, adelantar, subir ──────────────────────────────────────────────

export interface DatosRequisitos {
  vpo?: boolean;
  vpa?: boolean;
  labs?: boolean;
  /** Donación de hemocomponentes: 0, 1 o 2 donadores (cumplida con ≥ 1; no bloquea). */
  donadores?: 0 | 1 | 2;
  duracionMin?: number | null;
}

export async function guardarRequisitos(
  cliente: ClienteSupabase,
  d: { ref: RefCirugia; datos: DatosRequisitos; version?: number },
): Promise<ResultadoMesa<{ version: number }>> {
  if (!esRef(d?.ref) || !d.datos || typeof d.datos !== "object") return DATOS;
  const p: Record<string, unknown> = {};
  for (const k of ["vpo", "vpa", "labs"] as const) {
    if (d.datos[k] !== undefined) {
      if (typeof d.datos[k] !== "boolean") return DATOS;
      p[k] = d.datos[k];
    }
  }
  if (d.datos.donadores !== undefined) {
    if (!enteroEntre(d.datos.donadores, 0, 2)) return DATOS;
    p.donadores = d.datos.donadores;
  }
  if (d.datos.duracionMin !== undefined) {
    if (d.datos.duracionMin !== null && !enteroEntre(d.datos.duracionMin, 10, 960)) return DATOS;
    p.duracion_min = d.datos.duracionMin;
  }
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_requisitos", {
    p_ref_tipo: d.ref.tipo,
    p_ref_id: d.ref.id,
    p_datos: p as never,
    p_version: version(d.version),
  });
  if (error) return fallo(error);
  return {
    ok: true,
    avisos: [],
    version: Number((data as { version?: number } | null)?.version ?? 0),
  };
}

export async function adelantar(
  cliente: ClienteSupabase,
  d: { ref: RefCirugia; adelantar: boolean },
): Promise<ResultadoMesa> {
  if (!esRef(d?.ref) || typeof d.adelantar !== "boolean") return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_mesa_adelantar", {
    p_ref_tipo: d.ref.tipo,
    p_ref_id: d.ref.id,
    p_adelantar: d.adelantar,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

/** El jefe sube (o baja) una cirugía de Argus a la vista del moderador. */
export async function subirAColegiada(
  cliente: ClienteSupabase,
  d: { ref: RefCirugia; subir: boolean },
): Promise<ResultadoMesa> {
  if (!esRef(d?.ref) || d.ref.tipo === "pendiente" || typeof d.subir !== "boolean") return DATOS;
  const { error } = await cliente
    .schema("app")
    .rpc("fn_mesa_subir", { p_ref_tipo: d.ref.tipo, p_ref_id: d.ref.id, p_subir: d.subir });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

/**
 * 1185: el código que le falta a una cirugía de la cola (Piso o consulta externa vieja) antes de
 * apartarla: el CIE-9 de la operación con su complemento y, si la estancia no lo trae, el CIE-10.
 * La base aplica la misma captura de 1138 (catálogo, que sea cirugía, complemento obligatorio).
 */
export async function completarCodigo(
  cliente: ClienteSupabase,
  d: {
    ref: RefCirugia;
    operacion?: { codigo: string; complemento: string };
    diagnostico?: { codigo: string; complemento: string };
    /** Cómo estaba al abrir lo que se manda (1362). */
    visto?: Visto<CodigosVistos>;
    clave?: string;
  },
): Promise<ResultadoMesa> {
  if (
    !esRef(d?.ref) ||
    d.ref.tipo === "pendiente" ||
    (d.visto !== undefined && !codigosVistosValidos(d.visto)) ||
    (d.clave !== undefined && !esId(d.clave))
  )
    return DATOS;
  const texto = (x: { codigo: string; complemento: string } | undefined) =>
    !x ||
    (typeof x.codigo === "string" &&
      x.codigo.length <= 12 &&
      typeof x.complemento === "string" &&
      x.complemento.length <= 500);
  if (!texto(d.operacion) || !texto(d.diagnostico)) return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_mesa_completar_codigo", {
    p_ref_tipo: d.ref.tipo,
    p_ref_id: d.ref.id,
    p_procedimiento_cie9: d.operacion?.codigo,
    p_procedimiento_texto: d.operacion?.complemento,
    p_diagnostico_cie10: d.diagnostico?.codigo,
    p_diagnostico_texto: d.diagnostico?.complemento,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) {
    const f = fallo(error);
    return f.choque ? { ...f, nombres: await nombresDelChoque(cliente, f.choque, d) } : f;
  }
  return { ok: true, avisos: [] };
}

/** 1498: corrige el procedimiento de una cirugía ya programada, desde la mesa (también de quien solo usa la colegiada). */
export async function corregirProcedimiento(
  cliente: ClienteSupabase,
  d: {
    programacionId: string;
    operacion: { codigo: string; complemento: string };
    /** Lo que decía al abrir. */
    visto: Visto<CodigosVistos>;
    clave?: string;
  },
): Promise<ResultadoMesa> {
  const o = d?.operacion;
  if (
    !esId(d?.programacionId) ||
    typeof o?.codigo !== "string" ||
    o.codigo.length > 12 ||
    typeof o.complemento !== "string" ||
    o.complemento.length > 500 ||
    !codigosVistosValidos(d.visto) ||
    (d.clave !== undefined && !esId(d.clave))
  )
    return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_mesa_corregir_procedimiento", {
    p_programacion: d.programacionId,
    p_procedimiento_cie9: o.codigo,
    p_procedimiento_texto: o.complemento,
    p_visto: d.visto as Json,
    p_clave: d.clave,
  });
  if (error) {
    const f = fallo(error);
    return f.choque ? { ...f, nombres: await nombresDelChoque(cliente, f.choque, d) } : f;
  }
  return { ok: true, avisos: [] };
}

// ── Presentes ─────────────────────────────────────────────────────────────────

/** Auto-presente: al abrir la mesa durante la junta (no hace nada fuera de ella o si lo quitaron). */
export async function llegue(
  cliente: ClienteSupabase,
  d: { cicloId: string },
): Promise<ResultadoMesa<{ presente: boolean }>> {
  if (!esId(d?.cicloId)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_llegue", { p_ciclo: d.cicloId });
  if (error) return fallo(error);
  return {
    ok: true,
    avisos: [],
    presente: (data as { presente?: boolean } | null)?.presente === true,
  };
}

export async function marcarPresente(
  cliente: ClienteSupabase,
  d: {
    cicloId: string;
    personalId: string;
    presente: boolean;
    origen?: "moderador" | "alta_en_junta";
  },
): Promise<ResultadoMesa> {
  if (!esId(d?.cicloId) || !esId(d.personalId) || typeof d.presente !== "boolean") return DATOS;
  if (d.origen !== undefined && !["moderador", "alta_en_junta"].includes(d.origen)) return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_mesa_presente", {
    p_ciclo: d.cicloId,
    p_personal: d.personalId,
    p_presente: d.presente,
    p_origen: d.origen ?? "moderador",
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

// ── Compromisos ───────────────────────────────────────────────────────────────

export interface DatosCompromiso {
  cicloId?: string;
  general?: boolean;
  programacionId?: string | null;
  responsableServicioHospitalId?: string;
  responsablePersonalId?: string | null;
  texto?: string;
  paraFecha?: string;
}

export async function guardarCompromiso(
  cliente: ClienteSupabase,
  d: {
    id: string | null;
    datos: DatosCompromiso;
    version?: number;
    clave?: string;
    /** Al corregir uno ya anotado: lo que se toca, como se veía (1441). */
    visto?: Visto<CompromisoVisto>;
  },
): Promise<ResultadoMesa<{ id: string }>> {
  if (d?.id !== null && !esId(d?.id)) return DATOS;
  const x = d.datos ?? {};
  const p: Record<string, unknown> = {};
  if (x.cicloId !== undefined) {
    if (!esId(x.cicloId)) return DATOS;
    p.ciclo_id = x.cicloId;
  }
  if (x.general !== undefined) p.general = x.general === true;
  if (x.programacionId !== undefined) {
    if (x.programacionId !== null && !esId(x.programacionId)) return DATOS;
    p.programacion_id = x.programacionId;
  }
  if (x.responsableServicioHospitalId !== undefined) {
    if (!esId(x.responsableServicioHospitalId)) return DATOS;
    p.responsable_servicio_hospital_id = x.responsableServicioHospitalId;
  }
  if (x.responsablePersonalId !== undefined) {
    if (x.responsablePersonalId !== null && !esId(x.responsablePersonalId)) return DATOS;
    p.responsable_personal_id = x.responsablePersonalId;
  }
  if (x.texto !== undefined) p.texto = String(x.texto).trim().slice(0, 200);
  if (x.paraFecha !== undefined) {
    if (!esFecha(x.paraFecha)) return DATOS;
    p.para_fecha = x.paraFecha;
  }
  if (!vistoYClaveValidos(d)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_guardar_compromiso", {
    p_compromiso: d.id as string,
    p_datos: p as never,
    p_version: version(d.version),
    p_clave: d.clave,
    p_visto: d.visto as Json | undefined,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [], id: String((data as { id?: string } | null)?.id ?? "") };
}

export async function revisarCompromiso(
  cliente: ClienteSupabase,
  d: {
    id: string;
    estado: EstadoCompromiso;
    version?: number;
    /** Cómo se veía al tocar (1441). */
    visto?: Visto<{ estado: EstadoCompromiso }>;
    clave?: string;
  },
): Promise<ResultadoMesa> {
  if (
    !esId(d?.id) ||
    !["cumplido", "no_cumplido", "pendiente"].includes(d.estado) ||
    !vistoYClaveValidos(d)
  )
    return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_revisar_compromiso", {
    p_compromiso: d.id,
    p_estado: d.estado,
    p_version: version(d.version),
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

// ── Cierre e impresión ────────────────────────────────────────────────────────

export async function cerrarJunta(
  cliente: ClienteSupabase,
  d: { cicloId: string; version?: number },
): Promise<ResultadoMesa<{ autorizadas: number; aceptadas: number }>> {
  if (!esId(d?.cicloId)) return DATOS;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_cerrar_colegiada", { p_ciclo: d.cicloId, p_version: version(d.version) });
  if (error) return fallo(error);
  const x = (data ?? {}) as { autorizadas?: number; aceptadas?: number };
  return {
    ok: true,
    avisos: [],
    autorizadas: Number(x.autorizadas ?? 0),
    aceptadas: Number(x.aceptadas ?? 0),
  };
}

// ── Configuración ─────────────────────────────────────────────────────────────

export async function guardarHorario(
  cliente: ClienteSupabase,
  d: {
    salaId: string | null;
    /** null en una sala = volver a heredar el del hospital. */
    horarios: { jornada: Jornada; turno: Turno; horario: HorarioTurno }[] | null;
    version?: number;
    /** Las horas que se tocaron, como se veían (1425). */
    visto?: Visto<HorarioVisto>;
    clave?: string;
  },
): Promise<ResultadoMesa<{ recalculados: number }>> {
  if (d?.salaId !== null && !esId(d?.salaId)) return DATOS;
  if (d.horarios === null && d.salaId === null) return DATOS;
  if (
    d.horarios !== null &&
    (!Array.isArray(d.horarios) || d.horarios.length === 0 || d.horarios.length > 6)
  )
    return DATOS;
  if (!vistoYClaveValidos(d)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_guardar_horario", {
    p_sala: d.salaId as string,
    p_horarios: (d.horarios?.map((h) => ({ jornada: h.jornada, turno: h.turno, ...h.horario })) ??
      null) as never,
    p_version: version(d.version),
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  return {
    ok: true,
    avisos: [],
    recalculados: Number((data as { recalculados?: number } | null)?.recalculados ?? 0),
  };
}

export async function guardarReglas(
  cliente: ClienteSupabase,
  d: {
    espaciosPorTurno: number;
    extraSiSobranMin: number;
    /** Tiempo de sala de fábrica (30–600); sin él no cambia. */
    tiempoSalaMin?: number;
    version?: number;
    /** La regla que se tocó, como se veía (1425). */
    visto?: Visto<ReglasVistas>;
    clave?: string;
  },
): Promise<ResultadoMesa> {
  if (!enteroEntre(d?.espaciosPorTurno, 1, 6) || !enteroEntre(d.extraSiSobranMin, 0, 720))
    return DATOS;
  if (d.tiempoSalaMin !== undefined && !enteroEntre(d.tiempoSalaMin, 30, 600)) return DATOS;
  if (!vistoYClaveValidos(d)) return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_mesa_guardar_reglas", {
    p_espacios: d.espaciosPorTurno,
    p_extra_min: d.extraSiSobranMin,
    p_version: version(d.version),
    p_tiempo_sala: d.tiempoSalaMin,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  return { ok: true, avisos: [] };
}

export async function guardarServicioMesa(
  cliente: ClienteSupabase,
  d: {
    servicioHospitalId: string;
    datos: { icono?: string | null; respondeCompromisos?: boolean; abreviatura?: string };
    version?: number;
    /** Lo que se toca, como se veía (1426). */
    visto?: Visto<ServicioVisto>;
    clave?: string;
  },
): Promise<ResultadoMesa<{ cambio: boolean }>> {
  if (!esId(d?.servicioHospitalId) || !d.datos || !vistoYClaveValidos(d)) return DATOS;
  const p: Record<string, unknown> = {};
  if (d.datos.icono !== undefined) {
    if (d.datos.icono !== null && !/^[a-z0-9-]{1,40}$/.test(d.datos.icono)) return DATOS;
    p.icono = d.datos.icono;
  }
  if (d.datos.respondeCompromisos !== undefined)
    p.responde_compromisos = d.datos.respondeCompromisos === true;
  if (d.datos.abreviatura !== undefined) p.abreviatura = String(d.datos.abreviatura).trim();
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_guardar_servicio", {
    p_servicio_hospital: d.servicioHospitalId,
    p_datos: p as never,
    p_version: version(d.version),
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  if (error) return fallo(error);
  return {
    ok: true,
    avisos: [],
    cambio: (data as { cambio?: boolean } | null)?.cambio === true,
  };
}
