/**
 * Piezas comunes de la capa de datos de la mesa de la colegiada: traducir el error de la base al
 * `ResultadoMesa` y validar la forma de lo que llega. Sin Next (patrón MCP: funciones
 * `(cliente, datos)`); quién puede qué lo decide la base con la sesión.
 */
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { choqueDeError, type Choque } from "@/lib/dominio/guardado";
import type { CodigoMesa, RefCirugia, Turno } from "@/lib/dominio/quirofano/mesa/tipos";

export const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const TURNOS: readonly Turno[] = ["matutino", "vespertino", "nocturno"];

export const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export const esFecha = (v: unknown): v is string => typeof v === "string" && FECHA.test(v);
export const esTurno = (v: unknown): v is Turno =>
  typeof v === "string" && (TURNOS as string[]).includes(v);
export const esRef = (r: unknown): r is RefCirugia =>
  !!r &&
  typeof r === "object" &&
  ["cirugia", "estancia", "pendiente"].includes((r as RefCirugia).tipo) &&
  esId((r as RefCirugia).id);
export const version = (v: unknown): number | undefined =>
  Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined;
export const enteroEntre = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** Forma de lo visto y de la clave contra repetidos que manda la pantalla; los datos los revisa la base. */
export const vistoYClaveValidos = (d: { visto?: unknown; clave?: unknown }) =>
  (d.visto === undefined ||
    (!!d.visto && typeof d.visto === "object" && !Array.isArray(d.visto))) &&
  (d.clave === undefined || esId(d.clave));

export const DATOS = { ok: false as const, mensaje: "Revisa los datos.", codigo: "datos" as const };

/** Pistas de la base que tienen código propio en la mesa. */
const POR_PISTA: Partial<Record<string, CodigoMesa>> = {
  ocupado: "ocupado",
  no_cabe: "no_cabe",
  confirmar_forzar: "confirmar_forzar",
};

interface FalloMesa {
  ok: false;
  mensaje: string;
  codigo: CodigoMesa | null;
  pista: string | null;
  choque?: Choque;
}

export function fallo(
  error: { code?: string; message?: string; hint?: string; details?: string } | null,
): FalloMesa {
  const choque = error && choqueDeError(error);
  return choque ? { ...clasificar(error), choque } : clasificar(error);
}

function clasificar(
  error: { code?: string; message?: string; hint?: string } | null,
): Omit<FalloMesa, "choque"> {
  const m = error?.message?.trim() || NO_SE_PUDO;
  const conPunto = /[.!?»]$/.test(m) ? m : `${m}.`;
  const pista = error?.hint ?? null;
  const porPista = pista ? POR_PISTA[pista] : undefined;
  if (porPista) return { ok: false, mensaje: conPunto, codigo: porPista, pista };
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
    case "repetido":
    case "traslape":
      return { ok: false, mensaje: conPunto, codigo: "ocupado", pista };
    case "restriccion":
    case "formato":
      return { ok: false, mensaje: "Revisa los datos.", codigo: "datos", pista };
    default:
      return { ok: false, mensaje: NO_SE_PUDO, codigo: null, pista };
  }
}

/** Los avisos `[{clave, texto}]` de una respuesta, en texto. */
export const avisosDe = (d: unknown): string[] => {
  const a = (d as { avisos?: unknown } | null)?.avisos;
  return Array.isArray(a)
    ? a
        .map((x) => (typeof x === "string" ? x : (x as { texto?: unknown } | null)?.texto))
        .filter((x): x is string => typeof x === "string")
    : [];
};
