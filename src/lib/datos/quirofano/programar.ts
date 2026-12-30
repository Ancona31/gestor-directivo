import type { Json } from "@/tipos/bd";
import { choqueDeError, type Choque, type Visto } from "@/lib/dominio/guardado";
import { nombresDelChoque } from "@/lib/datos/quirofano/choque-codigo";
import { codigosVistosValidos, type CodigosVistos } from "@/lib/dominio/quirofano/choque-codigo";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { errorComplemento } from "@/lib/dominio/complemento";

import type { EstadoMaterial } from "@/lib/dominio/quirofano/tipos";
import { textoReglaDeFecha } from "@/lib/dominio/quirofano/mensajes-fecha";

/**
 * Casos de uso de «Mi servicio» de Quirófano (Q2A, 0902) con el cliente que se reciba: validan la
 * forma, llaman a la base y traducen su error. No conocen Next (ni cookies ni refresco): las
 * acciones de `src/lib/servidor/quirofano/programar.ts` solo les pasan el cliente de la sesión.
 * Material y código de las cirugías del servicio; programar, mover y reordenar viven en
 * `mi-servicio/operaciones.ts`. Solo el jefe y su suplente: lo comprueba la base, que toma el
 * servicio y la unidad de la sesión (nunca del navegador); los ids que llegan se buscan dentro de
 * ellos (uno ajeno es «no existe») y su mensaje llega en llano, sin el detalle de Postgres.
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
  | {
      ok: false;
      mensaje: string;
      codigo: CodigoProgramar | null;
      /** Otra persona ya puso ese dato: qué hay, quién y cuándo. */
      choque?: Choque;
      /** Los nombres del catálogo de los códigos que chocan, por código; solo para enseñarlos. */
      nombres?: Record<string, string>;
    };

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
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

/** Un código del catálogo con el complemento del médico (lo que se guarda, 1134–1136). */
export interface CodigoCapturado {
  codigo: string;
  complemento: string;
}

const CIE9 = /^\d{2}(\.?[0-9a-z]{1,2})?$/i;
const CIE10 = /^[a-z]\d{2}(\.?[0-9a-z]{1,4})?$/i;
const limpio = (t: string) => t.replace(/\s+/g, " ").trim();

/**
 * La forma de un código capturado: código con forma de CIE y complemento con la regla común
 * (cortesía: la base exige además que exista, que sea cirugía y que no sea el nombre oficial).
 * Devuelve el error en llano o null.
 */
function errorCodigoCapturado(
  catalogo: "cie9" | "cie10",
  c: CodigoCapturado | null | undefined,
): string | null {
  if (c == null) return null;
  if (typeof c !== "object" || typeof c.codigo !== "string" || typeof c.complemento !== "string")
    return "Revisa los datos.";
  if (!(catalogo === "cie9" ? CIE9 : CIE10).test(c.codigo.trim()))
    return catalogo === "cie9"
      ? "Falta la operación: búscala y elígela del catálogo CIE-9."
      : "Falta el diagnóstico: búscalo y elígelo del catálogo CIE-10.";
  return errorComplemento(catalogo, c.complemento);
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

/**
 * Corrige el procedimiento de una cirugía ya programada (1498), desde «Mi servicio». `visto`: lo que decía al abrir; si otra
 * persona ya lo cambió, no se pisa y `choque` dice cuál quedó. Quien la programó, el jefe y su suplente (lo comprueba la base).
 */
export async function corregirProcedimiento(
  cliente: ClienteSupabase,
  d: {
    programacionId: string;
    operacion: CodigoCapturado;
    visto: Visto<CodigosVistos>;
    clave?: string;
  },
): Promise<ResultadoProgramar<{ cambio: boolean }>> {
  if (
    !esId(d?.programacionId) ||
    !d.operacion ||
    !codigosVistosValidos(d.visto) ||
    (d.clave !== undefined && !esId(d.clave))
  )
    return DATOS;
  const mal = errorCodigoCapturado("cie9", d.operacion);
  if (mal) return { ok: false, mensaje: mal, codigo: "datos" };
  try {
    const { data, error } = await cliente.schema("app").rpc("fn_corregir_procedimiento", {
      p_programacion: d.programacionId,
      p_procedimiento_cie9: d.operacion.codigo.trim(),
      p_procedimiento_texto: limpio(d.operacion.complemento),
      p_visto: d.visto as Json,
      p_clave: d.clave,
    });
    if (error) {
      const f = fallo(error);
      if (f.codigo === "sin_permiso")
        f.mensaje = "Lo corrigen quien la programó, el jefe del servicio y su suplente.";
      const choque = choqueDeError(error);
      return choque ? { ...f, choque, nombres: await nombresDelChoque(cliente, choque, d) } : f;
    }
    return { ok: true, cambio: !!(data as { cambio?: boolean } | null)?.cambio, avisos: [] };
  } catch {
    return fallo(null);
  }
}

/** Una cirugía de Piso ya programada sin código (las de antes de 1138: `app.cirugias_sin_codigo`). */
export interface CirugiaSinCodigo {
  cirugiaId: string;
  paciente: string;
  cama: string | null;
  fecha: string;
  /** «3 de diciembre, turno matutino, primera hora». */
  nombre: string;
  /** Lo que se ve hoy de la operación (el texto de Piso) y su código ("" = falta). */
  procedimiento: string;
  procedimientoCie9: string;
  diagnostico: string;
  diagnosticoCie10: string;
}

/**
 * Las cirugías de Piso programadas (de hoy en adelante) sin código de operación o de diagnóstico:
 * no se inventa ninguno; el jefe o su suplente las completa. [] si no se pudo leer.
 */
export async function leerCirugiasSinCodigo(cliente: ClienteSupabase): Promise<CirugiaSinCodigo[]> {
  const { data, error } = await cliente.schema("app").rpc("cirugias_sin_codigo");
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).flatMap((x) => {
    const texto = (k: string) => (typeof x[k] === "string" ? (x[k] as string) : "");
    return esId(x.cirugia_id)
      ? [
          {
            cirugiaId: x.cirugia_id,
            paciente: texto("paciente"),
            cama: texto("cama") || null,
            fecha: texto("fecha"),
            nombre: texto("nombre"),
            procedimiento: texto("procedimiento"),
            procedimientoCie9: texto("procedimiento_cie9"),
            diagnostico: texto("diagnostico"),
            diagnosticoCie10: texto("diagnostico_cie10"),
          },
        ]
      : [];
  });
}

/**
 * Completa el código (y su complemento) de una cirugía viva que no lo tiene (1138). Solo lo que
 * falta. Con `visto` y el módulo protegido, si otra persona ya lo puso no se cambia y `choque` dice cuál quedó; sin él,
 * lo que ya tiene código se queda como está. Jefe o suplente (lo comprueba la base).
 */
export async function completarCodigo(
  cliente: ClienteSupabase,
  cirugiaId: string,
  d: {
    operacion?: CodigoCapturado | null;
    diagnostico?: CodigoCapturado | null;
    visto?: Visto<CodigosVistos>;
    clave?: string;
  },
): Promise<ResultadoProgramar<{ cambio: boolean }>> {
  if (
    !esId(cirugiaId) ||
    !d ||
    (!d.operacion && !d.diagnostico) ||
    (d.visto !== undefined && !codigosVistosValidos(d.visto)) ||
    (d.clave !== undefined && !esId(d.clave))
  )
    return DATOS;
  const mal =
    errorCodigoCapturado("cie9", d.operacion) ?? errorCodigoCapturado("cie10", d.diagnostico);
  if (mal) return { ok: false, mensaje: mal, codigo: "datos" };
  try {
    const { data, error } = await cliente.schema("app").rpc("fn_completar_codigo", {
      p_cirugia: cirugiaId,
      p_procedimiento_cie9: (d.operacion?.codigo.trim() ?? null) as string,
      p_procedimiento_texto: (d.operacion ? limpio(d.operacion.complemento) : null) as string,
      p_diagnostico_cie10: (d.diagnostico?.codigo.trim() ?? null) as string,
      p_diagnostico_texto: (d.diagnostico ? limpio(d.diagnostico.complemento) : null) as string,
      p_visto: d.visto as Json | undefined,
      p_clave: d.clave,
    });
    if (error) {
      const choque = choqueDeError(error);
      if (!choque) return fallo(error);
      return { ...fallo(error), choque, nombres: await nombresDelChoque(cliente, choque, d) };
    }
    return { ok: true, cambio: !!(data as { cambio?: boolean } | null)?.cambio, avisos: [] };
  } catch {
    return fallo(null);
  }
}
