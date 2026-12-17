import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { esTipoSangre } from "@/lib/dominio/quirofano/sangre";
import type { EstadoMaterial } from "@/lib/dominio/quirofano/tipos";
import { textoReglaDeFecha } from "@/lib/dominio/quirofano/mensajes-fecha";

/**
 * Casos de uso de «Mi servicio» de Quirófano (Q2A, 0902) con el cliente que se reciba: validan la
 * forma, llaman a la base y traducen su error. No conocen Next (ni cookies ni refresco): las
 * acciones de `src/lib/servidor/quirofano/programar.ts` solo les pasan el cliente de la sesión.
 * Solo el jefe y su suplente programan y
 * mueven: lo comprueba la base, que toma el servicio y la unidad de la sesión (nunca del
 * navegador); los ids que llegan se buscan dentro de ellos (uno ajeno es «no existe»).
 *
 * El lugar llega como «día quirúrgico + minuto» (lo que maneja el tablero); la base lo vuelve
 * instante con la zona de SU unidad (`app.instante_quirofano`). Nada se encima: lo impone la base;
 * su mensaje llega en llano y sin el detalle de Postgres («No alcanza el tiempo quirúrgico para
 * esta cirugía», «Ese horario se acaba de ocupar»).
 *
 * Devuelven `{ ok: true, … }` o `{ ok: false, mensaje, codigo }`.
 */

export type CodigoProgramar = "sin_permiso" | "conflicto" | "no_existe" | "datos" | "regla";

export interface AvisoProgramar {
  clave: string;
  texto: string;
}

export type ResultadoProgramar<T = object> =
  | ({ ok: true; avisos: AvisoProgramar[] } & T)
  | { ok: false; mensaje: string; codigo: CodigoProgramar | null };

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const esMinuto = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 2880;
const DATOS = { ok: false as const, mensaje: "Revisa los datos.", codigo: "datos" as const };

function fallo(error: { code?: string; message?: string; hint?: string } | null): {
  ok: false;
  mensaje: string;
  codigo: CodigoProgramar | null;
} {
  // Reglas de fecha (hint «hoy» o «pasado»): en llano, nunca «de mañana en adelante».
  const m =
    textoReglaDeFecha(error?.hint, error?.message) ?? (error?.message?.trim() || NO_SE_PUDO);
  switch (codigoDeSqlstate(error?.code)) {
    case "sin_permiso":
      return {
        ok: false,
        mensaje: m.startsWith("Pasaron más de 10 minutos")
          ? m
          : "Solo el jefe del servicio y su suplente programan y mueven cirugías.",
        codigo: "sin_permiso",
      };
    case "conflicto_version":
      return {
        ok: false,
        mensaje: "Alguien la cambió mientras tanto. Vuelve a intentarlo.",
        codigo: "conflicto",
      };
    case "no_encontrado":
      return { ok: false, mensaje: "Ya no está. Vuelve a cargar.", codigo: "no_existe" };
    case "dato_invalido":
      return { ok: false, mensaje: m, codigo: "datos" };
    case "regla":
      return { ok: false, mensaje: m, codigo: "regla" };
    default:
      return { ok: false, mensaje: NO_SE_PUDO, codigo: null };
  }
}

/** Lo que se contesta cuando ni siquiera se pudo llegar a la base. */
export const NO_SE_PUDO_PROGRAMAR: ResultadoProgramar<never> = fallo(null);

const avisosDe = (d: unknown): AvisoProgramar[] => {
  const a = (d as { avisos?: unknown } | null)?.avisos;
  return Array.isArray(a)
    ? a.filter(
        (x): x is AvisoProgramar =>
          !!x && typeof x.clave === "string" && typeof x.texto === "string",
      )
    : [];
};

/** El instante del lugar en la zona de la unidad de la sesión. */
async function instante(cliente: ClienteSupabase, fecha: string, minuto: number) {
  const { data, error } = await cliente
    .schema("app")
    .rpc("instante_quirofano", { p_fecha: fecha, p_minuto: minuto });
  return { instante: error || typeof data !== "string" ? null : data, error };
}

export interface Lugar {
  salaId: string;
  /** Día quirúrgico «AAAA-MM-DD». */
  fecha: string;
  /** Minuto dentro del día quirúrgico (el de madrugada del nocturno, ≥ 1440). */
  inicioMin: number;
}

const lugarValido = (l: Lugar | null | undefined): l is Lugar =>
  !!l &&
  esId(l.salaId) &&
  typeof l.fecha === "string" &&
  FECHA.test(l.fecha) &&
  esMinuto(l.inicioMin);

export interface DatosProgramar extends Lugar {
  /** Piso: la estancia; consulta externa: la cirugía en cola. */
  estanciaId?: string | null;
  cirugiaId?: string | null;
  duracionMin: number;
  cirujanoId?: string | null;
  sangre?: { paquetes: number; tipo: string } | null;
  notas?: string | null;
  /** El paciente está marcado «Sin protocolo completo» (camino 2) y se programa así. */
  sinProtocolo?: boolean;
  /** Clave de idempotencia (un doble toque no programa dos veces). */
  clave: string;
}

export async function programar(
  cliente: ClienteSupabase,
  d: DatosProgramar,
): Promise<ResultadoProgramar<{ programacionId: string; nombre: string | null }>> {
  if (!d || !lugarValido(d) || !esId(d.clave)) return DATOS;
  const estancia = d.estanciaId ?? null;
  const cirugia = d.cirugiaId ?? null;
  if ((estancia === null) === (cirugia === null)) return DATOS;
  if ((estancia !== null && !esId(estancia)) || (cirugia !== null && !esId(cirugia))) return DATOS;
  if (!Number.isInteger(d.duracionMin) || d.duracionMin < 10 || d.duracionMin > 960)
    return { ok: false, mensaje: "Pon la duración de la cirugía.", codigo: "datos" };
  if (d.cirujanoId != null && !esId(d.cirujanoId)) return DATOS;
  const sangre = d.sangre ?? null;
  if (
    sangre &&
    (!Number.isInteger(sangre.paquetes) ||
      sangre.paquetes < 1 ||
      sangre.paquetes > 10 ||
      !esTipoSangre(sangre.tipo))
  )
    return { ok: false, mensaje: "Revisa los paquetes de sangre y el tipo.", codigo: "datos" };
  const notas = (d.notas ?? "").trim();
  if (notas.length > 500)
    return { ok: false, mensaje: "Las notas caben en 500 letras.", codigo: "datos" };
  try {
    const t = await instante(cliente, d.fecha, d.inicioMin);
    if (!t.instante) return fallo(t.error as { code?: string; message?: string } | null);
    const { data, error } = await cliente.schema("app").rpc("fn_programar", {
      p_cirugia: cirugia as string,
      p_estancia: estancia as string,
      p_sala: d.salaId,
      p_inicio: t.instante,
      p_duracion_min: d.duracionMin,
      p_cirujano: (d.cirujanoId ?? null) as string,
      p_sangre: sangre
        ? { paquetes: sangre.paquetes, tipo: sangre.tipo }
        : (null as unknown as string),
      p_notas: (notas || null) as string,
      p_sin_protocolo: !!d.sinProtocolo,
      p_clave: d.clave,
    });
    if (error) return fallo(error);
    const r = data as { programacion_id?: string; nombre?: { texto?: string } | null } | null;
    if (!r?.programacion_id) return fallo(null);
    return {
      ok: true,
      programacionId: r.programacion_id,
      nombre: r.nombre?.texto ?? null,
      avisos: avisosDe(data),
    };
  } catch {
    return fallo(null);
  }
}

export async function mover(
  cliente: ClienteSupabase,
  programacionId: string,
  lugar: Lugar,
  version?: number | null,
): Promise<ResultadoProgramar<{ lote: string | null }>> {
  if (!esId(programacionId) || !lugarValido(lugar)) return DATOS;
  if (version != null && !Number.isInteger(version)) return DATOS;
  try {
    const t = await instante(cliente, lugar.fecha, lugar.inicioMin);
    if (!t.instante) return fallo(t.error as { code?: string; message?: string } | null);
    const { data, error } = await cliente.schema("app").rpc("fn_mover_programacion", {
      p_programacion: programacionId,
      p_sala: lugar.salaId,
      p_inicio: t.instante,
      p_version: (version ?? null) as number,
    });
    if (error) return fallo(error);
    const r = data as { lote?: string | null } | null;
    return { ok: true, lote: r?.lote ?? null, avisos: avisosDe(data) };
  } catch {
    return fallo(null);
  }
}

export async function deshacer(
  cliente: ClienteSupabase,
  lote: string,
): Promise<ResultadoProgramar> {
  if (!esId(lote)) return DATOS;
  try {
    const { data, error } = await cliente.schema("app").rpc("fn_deshacer_cambio", { p_lote: lote });
    return error ? fallo(error) : { ok: true, avisos: avisosDe(data) };
  } catch {
    return fallo(null);
  }
}

export async function intercambiar(
  cliente: ClienteSupabase,
  a: string,
  b: string,
): Promise<ResultadoProgramar<{ lote: string | null }>> {
  if (!esId(a) || !esId(b) || a === b) return DATOS;
  try {
    const { data, error } = await cliente.schema("app").rpc("fn_intercambiar", { p_a: a, p_b: b });
    if (error) return fallo(error);
    return {
      ok: true,
      lote: (data as { lote?: string } | null)?.lote ?? null,
      avisos: avisosDe(data),
    };
  } catch {
    return fallo(null);
  }
}

export async function recorrer(
  cliente: ClienteSupabase,
  programacionId: string,
  lugar: Lugar,
): Promise<ResultadoProgramar<{ lote: string | null }>> {
  if (!esId(programacionId) || !lugarValido(lugar)) return DATOS;
  try {
    const t = await instante(cliente, lugar.fecha, lugar.inicioMin);
    if (!t.instante) return fallo(t.error as { code?: string; message?: string } | null);
    const { data, error } = await cliente.schema("app").rpc("fn_recorrer", {
      p_programacion: programacionId,
      p_sala: lugar.salaId,
      p_inicio: t.instante,
    });
    if (error) return fallo(error);
    return {
      ok: true,
      lote: (data as { lote?: string } | null)?.lote ?? null,
      avisos: avisosDe(data),
    };
  } catch {
    return fallo(null);
  }
}

export async function desprogramar(
  cliente: ClienteSupabase,
  programacionId: string,
  motivo?: string | null,
): Promise<ResultadoProgramar> {
  if (!esId(programacionId)) return DATOS;
  const m = (motivo ?? "").trim();
  if (m.length > 300)
    return { ok: false, mensaje: "El motivo cabe en 300 letras.", codigo: "datos" };
  try {
    const { error } = await cliente
      .schema("app")
      .rpc("fn_desprogramar", { p_programacion: programacionId, p_motivo: (m || null) as string });
    return error ? fallo(error) : { ok: true, avisos: [] };
  } catch {
    return fallo(null);
  }
}

/** Acomodo a mano de una cola (ids en orden; vacío = volver al sugerido). */
export async function ordenarCola(
  cliente: ClienteSupabase,
  cola: "piso" | "externa",
  ids: readonly string[],
): Promise<ResultadoProgramar> {
  if ((cola !== "piso" && cola !== "externa") || !Array.isArray(ids) || ids.length > 500)
    return DATOS;
  if (!ids.every(esId) || new Set(ids).size !== ids.length) return DATOS;
  try {
    const { error } = await cliente
      .schema("app")
      .rpc("fn_ordenar_cola", { p_cola: cola, p_ids: [...ids] });
    return error ? fallo(error) : { ok: true, avisos: [] };
  } catch {
    return fallo(null);
  }
}

const ESTADOS_MATERIAL: readonly EstadoMaterial[] = ["solicitado", "confirmado", "sin_existencia"];

/** El jefe o su suplente marca el material (de una cirugía o de un paciente de Piso sin fecha). */
export async function marcarMaterial(
  cliente: ClienteSupabase,
  objetivo: { cirugiaId: string } | { estanciaId: string },
  estado: EstadoMaterial,
): Promise<ResultadoProgramar<{ estado: EstadoMaterial }>> {
  const cirugia = "cirugiaId" in objetivo ? objetivo.cirugiaId : null;
  const estancia = "estanciaId" in objetivo ? objetivo.estanciaId : null;
  if (!ESTADOS_MATERIAL.includes(estado)) return DATOS;
  if (!(cirugia ? esId(cirugia) : esId(estancia))) return DATOS;
  try {
    const { data, error } = await cliente.schema("app").rpc("fn_marcar_material", {
      p_cirugia: cirugia as string,
      p_estancia: estancia as string,
      p_estado: estado,
    });
    if (error) return fallo(error);
    return { ok: true, estado: (data as { estado: EstadoMaterial }).estado, avisos: [] };
  } catch {
    return fallo(null);
  }
}

/** El nombre del material como lo guarda la base (0980): sin espacios de más, hasta 200 letras. */
const MAX_MATERIAL = 200;

/**
 * El jefe o su suplente pide el material de osteosíntesis de un paciente de Piso desde Quirófano
 * (0980, regla del 16-dic: «al programar… la opción de agregar material… no me debe bloquear»).
 * Sin texto, «Material a medida». Si ya había uno pedido, cambia su nombre (no se duplica).
 */
export async function pedirMaterial(
  cliente: ClienteSupabase,
  estanciaId: string,
  material: string,
  clave: string,
): Promise<ResultadoProgramar<{ solicitudId: string; nombre: string; estado: EstadoMaterial }>> {
  if (!esId(estanciaId) || !esId(clave) || typeof material !== "string") return DATOS;
  const texto = material.replace(/\s+/g, " ").trim();
  if (texto.length > MAX_MATERIAL)
    return { ok: false, mensaje: "El material cabe en 200 letras.", codigo: "datos" };
  try {
    const { data, error } = await cliente.schema("app").rpc("fn_pedir_material_simple", {
      p_estancia: estanciaId,
      p_material: texto,
      p_clave: clave,
    });
    if (error) return fallo(error);
    const d = data as unknown as { solicitud_id: string; nombre: string; estado: EstadoMaterial };
    return {
      ok: true,
      solicitudId: d.solicitud_id,
      nombre: d.nombre,
      estado: d.estado,
      avisos: [],
    };
  } catch {
    return fallo(null);
  }
}

/**
 * ¿La sesión es de quien programa (el jefe o su suplente)? Solo el rol (`app.es_jefe()`), no el
 * estado del quirófano: si la unidad aún no lo tiene listo, el tablero lo dice al llegar. `null` si
 * no se pudo saber (quien llama muestra el botón igual: el tablero valida y explica).
 */
export async function puedeProgramar(cliente: ClienteSupabase): Promise<boolean | null> {
  try {
    const { data, error } = await cliente.schema("app").rpc("es_jefe");
    if (error) return null;
    return data === true;
  } catch {
    return null;
  }
}
