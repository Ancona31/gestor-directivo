/**
 * Piezas comunes de la colegiada (E4B, 0987–0988) que siguen en uso tras retirar el tablero por
 * horas: resultado y error en llano, validación del lugar y del formulario corto (las pendientes de
 * otros servicios, `colegiada-pendientes-operaciones.ts`). Las escrituras de la mesa están en
 * `mesa/operaciones.ts`. Quién puede cada cosa lo decide la base, que toma la unidad, el servicio y la persona de
 * la sesión (nunca del llamador); los ids se buscan dentro de esa unidad (uno ajeno es «no existe»).
 *
 * El lugar llega como «día quirúrgico + minuto»; la base lo vuelve instante con la zona de SU
 * unidad (`app.instante_quirofano`). Nada se encima: lo impone la base y su mensaje llega en llano.
 *
 * Devuelven `{ ok: true, avisos, … }` o `{ ok: false, mensaje, codigo }`.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { choqueDeError, type Choque } from "@/lib/dominio/guardado";
import { errorComplemento } from "@/lib/dominio/complemento";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { nssParaGuardar } from "@/lib/dominio/quirofano/nss";
import { esTipoSangre } from "@/lib/dominio/quirofano/sangre";

export type CodigoColegiada = "sin_permiso" | "conflicto" | "no_existe" | "datos" | "regla";

export type ResultadoColegiada<T = object> =
  | ({ ok: true; avisos: string[] } & T)
  | {
      ok: false;
      mensaje: string;
      codigo: CodigoColegiada | null;
      pista?: string | null;
      /** Otra persona ya cambió ese dato: qué hay, quién y cuándo (1468). */
      choque?: Choque | null;
      /** Los nombres del catálogo de los códigos que chocan, por código; solo para enseñarlos. */
      nombres?: Record<string, string>;
    };

export const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const esMinuto = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 2880;
export const version = (v: unknown): number | undefined =>
  Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined;
export const DATOS = { ok: false as const, mensaje: "Revisa los datos.", codigo: "datos" as const };
export const texto = (v: unknown, max: number): string | null => {
  const t = typeof v === "string" ? v.trim() : "";
  return t ? t.slice(0, max) : null;
};

interface FalloColegiada {
  ok: false;
  mensaje: string;
  codigo: CodigoColegiada | null;
  pista: string | null;
}

export function fallo(
  error: { code?: string; message?: string; hint?: string; details?: string } | null,
): FalloColegiada & { choque?: Choque } {
  const choque = error && choqueDeError(error);
  return choque ? { ...clasificar(error), choque } : clasificar(error);
}

function clasificar(
  error: { code?: string; message?: string; hint?: string } | null,
): FalloColegiada {
  const m = error?.message?.trim() || NO_SE_PUDO;
  const conPunto = /[.!?»]$/.test(m) ? m : `${m}.`;
  const pista = error?.hint ?? null;
  switch (codigoDeSqlstate(error?.code)) {
    case "sin_permiso":
      return { ok: false, mensaje: conPunto, codigo: "sin_permiso", pista };
    case "conflicto_version":
      return {
        ok: false,
        mensaje: "Alguien la cambió mientras tanto. Vuelve a intentarlo.",
        codigo: "conflicto",
        pista,
      };
    case "no_encontrado":
      return { ok: false, mensaje: "Ya no está. Vuelve a cargar.", codigo: "no_existe", pista };
    case "dato_invalido":
      return { ok: false, mensaje: conPunto, codigo: "datos", pista };
    case "regla":
      return { ok: false, mensaje: conPunto, codigo: "regla", pista };
    default:
      return { ok: false, mensaje: NO_SE_PUDO, codigo: null, pista };
  }
}

export const avisosDe = (d: unknown): string[] => {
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

export const lugarValido = (l: LugarColegiado | null | undefined): l is LugarColegiado =>
  !!l &&
  esId(l.salaId) &&
  typeof l.fecha === "string" &&
  FECHA.test(l.fecha) &&
  esMinuto(l.inicioMin);

export async function instante(cliente: ClienteSupabase, l: LugarColegiado) {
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
  /** «Externo» o «Cama 218» (1244). Sin dato: la base la guarda vacía. */
  procedencia?: string | null;
}

/**
 * 1136: el complemento del diagnóstico y el de la operación son obligatorios al capturar (la base
 * además rechaza el que es solo el nombre oficial del código). null = están.
 */
export function faltaComplementoCorta(c: CirugiaCorta | null | undefined): string | null {
  if (!c || typeof c !== "object") return null;
  return errorComplemento("cie10", c.diagnostico) ?? errorComplemento("cie9", c.procedimiento);
}

export function cortaParaLaBase(
  c: CirugiaCorta | null | undefined,
): Record<string, unknown> | null {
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
    // Regla única del NSS de Quirófano: con el verificador bueno, a la base van solo los 10.
    nss: nssParaGuardar(c.nss) ?? texto(c.nss, 20) ?? "",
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
    procedencia: texto(c.procedencia, 30),
  };
}
