/**
 * Casos de uso de la configuración del quirófano (Q1, 0861: estreno y Servicios del hospital; las
 * salas, desde S5, en `mesa/configuracion.ts`) con el cliente
 * que se reciba: validan la forma, llaman a la base y traducen su error a `{ ok: false, error, codigo }`
 * (`codigo`: «sin_permiso», «conflicto», «no_existe», «datos», «repetido», «regla»). No conocen Next
 * (ni cookies ni refresco): las acciones de `src/lib/servidor/quirofano/configuracion.ts` les pasan
 * el cliente de la sesión. La base decide quién puede y toma la unidad de la sesión.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { choqueDeError, type Choque, type Visto } from "@/lib/dominio/guardado";
import type { MarcadosVistos, ServicioVisto } from "@/lib/dominio/quirofano/choque-servicio";
import type { Json } from "@/tipos/bd";
import { vistoYClaveValidos } from "./mesa/comun";

export type CodigoError =
  "sin_permiso" | "conflicto" | "no_existe" | "datos" | "repetido" | "regla";
export type Resultado<T = object> = ({ ok: true } & T) | Fallo;

interface Fallo {
  ok: false;
  error: string;
  codigo: CodigoError | null;
  /** Otra persona ya cambió ese dato: qué hay, quién y cuándo. */
  choque?: Choque;
}
/** Lo que se veía al abrir y la clave contra repetidos (1377). */
export interface SinPisar<T extends object> {
  visto?: Visto<T>;
  clave?: string;
}

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";

function fallo(
  error: { code?: string; message?: string; hint?: string; details?: string } | null,
): Fallo {
  const choque = error && choqueDeError(error);
  return choque ? { ...clasificar(error), choque } : clasificar(error);
}

function clasificar(error: { code?: string; message?: string } | null): Fallo {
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
const DATO_NO_VALIDO = { ok: false as const, error: "Revisa los datos.", codigo: "datos" as const };
export const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

// ── Estreno ──────────────────────────────────────────────────────────────────

/** El jefe titular estrena el quirófano de su hospital (su servicio queda de anfitrión). */
export async function estrenarQuirofano(cliente: ClienteSupabase): Promise<Resultado> {
  const { error } = await cliente.schema("app").rpc("fn_estrenar_quirofano");
  return error ? fallo(error) : { ok: true };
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
  sinPisar: SinPisar<ServicioVisto> = {},
): Promise<Resultado<{ id: string }>> {
  if (servicioId !== null && !esId(servicioId)) return DATO_NO_VALIDO;
  if (!vistoYClaveValidos(sinPisar)) return DATO_NO_VALIDO;
  const p: DatosServicioHospital = {};
  if (datos.nombre !== undefined) p.nombre = String(datos.nombre);
  if (datos.abreviatura !== undefined) p.abreviatura = String(datos.abreviatura);
  if (datos.color !== undefined) p.color = datos.color;
  if (datos.opera !== undefined) p.opera = datos.opera;
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_servicio_hospital", {
    p_servicio: servicioId as string,
    p_datos: p as never,
    p_version: version as number,
    p_visto: sinPisar.visto as Json | undefined,
    p_clave: sinPisar.clave,
  });
  return error ? fallo(error) : { ok: true, id: data as string };
}

/**
 * Quita (desmarca) un servicio. La base dice por qué no, si tiene salas, cirugías o personas. `cambio` false: otra
 * persona ya lo había quitado, no hay nada que deshacer.
 */
export async function quitarServicioHospital(
  cliente: ClienteSupabase,
  servicioId: string,
  clave?: string,
): Promise<Resultado<{ cambio: boolean }>> {
  if (!esId(servicioId) || !vistoYClaveValidos({ clave })) return DATO_NO_VALIDO;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_quitar_servicio_hospital", { p_servicio: servicioId, p_clave: clave });
  if (error) return fallo(error);
  return { ok: true, cambio: (data as { cambio?: boolean } | null)?.cambio === true };
}

/**
 * Las casillas del catálogo. Todo o nada. Con `visto` se aplica lo que se marcó y desmarcó sobre lo que hay ahora; sin
 * él, quedan marcados exactamente estos.
 */
export async function elegirServiciosHospital(
  cliente: ClienteSupabase,
  marcados: string[],
  sinPisar: SinPisar<MarcadosVistos> = {},
): Promise<Resultado> {
  if (!Array.isArray(marcados) || !marcados.every(esId)) return DATO_NO_VALIDO;
  if (!vistoYClaveValidos(sinPisar)) return DATO_NO_VALIDO;
  const { error } = await cliente.schema("app").rpc("fn_elegir_servicios_hospital", {
    p_marcados: marcados,
    p_visto: sinPisar.visto as Json | undefined,
    p_clave: sinPisar.clave,
  });
  return error ? fallo(error) : { ok: true };
}
