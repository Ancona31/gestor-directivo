/**
 * Casos de uso del ciclo de la colegiada (Q4A, 0982) con el cliente que se reciba: validan la forma,
 * llaman a la base y traducen su error. No conocen Next (ni cookies ni refresco): las acciones de
 * `src/lib/servidor/quirofano/colegiada.ts` les pasan el cliente de la sesión. Solo el moderador: lo
 * comprueba la base, que toma la unidad de la sesión (nunca del llamador); un id ajeno es «no existe».
 *
 * Cada uno devuelve `{ ok: true, … }` o `{ ok: false, error, codigo }` con el mensaje en llano.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { choqueDeError, type Choque } from "@/lib/dominio/guardado";
import { rangoDiasValido, type Junta } from "@/lib/dominio/quirofano/ciclo";
import type { JuntaVista } from "@/lib/dominio/quirofano/choque-junta";
import type { Json } from "@/tipos/bd";
import type { VistoYClave } from "./colegiada-enlace";
import { vistoYClaveValidos } from "./mesa/comun";

export type CodigoError = "sin_permiso" | "conflicto" | "no_existe" | "datos" | "regla";
export type Resultado<T = object> =
  | ({ ok: true } & T)
  | {
      ok: false;
      error: string;
      codigo: CodigoError | null;
      /** Otra persona ya cambió ese dato: qué hay, quién y cuándo (1443). */
      choque?: Choque | null;
    };

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";

interface FalloColegiada {
  ok: false;
  error: string;
  codigo: CodigoError | null;
}

function fallo(
  error: { code?: string; message?: string; hint?: string; details?: string } | null,
): FalloColegiada & { choque?: Choque } {
  const choque = error && choqueDeError(error);
  return choque ? { ...clasificar(error), choque } : clasificar(error);
}

function clasificar(error: { code?: string; message?: string } | null): FalloColegiada {
  const m = error?.message?.trim() || NO_SE_PUDO;
  const conPunto = /[.!?]$/.test(m) ? m : `${m}.`;
  switch (codigoDeSqlstate(error?.code)) {
    case "sin_permiso":
      return { ok: false, error: "Solo el moderador de la colegiada.", codigo: "sin_permiso" };
    case "conflicto_version":
      return {
        ok: false,
        error: "Alguien cambió esto mientras lo veías. Vuelve a cargar.",
        codigo: "conflicto",
      };
    case "no_encontrado":
      return { ok: false, error: "Ya no existe. Vuelve a cargar.", codigo: "no_existe" };
    case "dato_invalido":
      return { ok: false, error: conPunto, codigo: "datos" };
    case "regla":
      return { ok: false, error: conPunto, codigo: "regla" };
    default:
      return { ok: false, error: NO_SE_PUDO, codigo: null };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATO_NO_VALIDO = { ok: false as const, error: "Revisa los datos.", codigo: "datos" as const };
const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const version = (v: unknown): number | undefined =>
  Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined;

/** Lo que se puede cambiar de una junta (lo que falte no cambia). */
export type CambiosJunta = Partial<
  Pick<Junta, "dia" | "hora" | "rango" | "apertura" | "aperturaDia" | "aperturaHora" | "limiteHora">
>;

function datosJunta(c: CambiosJunta): Record<string, unknown> | null {
  const d: Record<string, unknown> = {};
  if (c.dia !== undefined) {
    if (!Number.isInteger(c.dia) || c.dia < 1 || c.dia > 5) return null;
    d.dia = c.dia;
  }
  for (const [llave, valor] of [
    ["hora", c.hora],
    ["limite_hora", c.limiteHora],
  ] as const) {
    if (valor === undefined) continue;
    if (typeof valor !== "string" || !HORA.test(valor)) return null;
    d[llave] = valor;
  }
  if (c.rango !== undefined) {
    if (!Array.isArray(c.rango) || !rangoDiasValido(c.rango)) return null;
    d.rango = c.rango;
  }
  if (c.apertura !== undefined) {
    if (c.apertura !== "dia" && c.apertura !== "al_cerrar") return null;
    d.apertura = c.apertura;
  }
  if (c.aperturaDia !== undefined && c.aperturaDia !== null) {
    if (!Number.isInteger(c.aperturaDia) || c.aperturaDia < 1 || c.aperturaDia > 5) return null;
    d.apertura_dia = c.aperturaDia;
  }
  if (c.aperturaHora !== undefined && c.aperturaHora !== null) {
    if (!HORA.test(c.aperturaHora)) return null;
    d.apertura_hora = c.aperturaHora;
  }
  return d;
}

/** Agrega (`id` nulo) o cambia una junta. */
export async function guardarJunta(
  cliente: ClienteSupabase,
  id: string | null,
  cambios: CambiosJunta,
  versionActual?: number | null,
  x: VistoYClave<Partial<JuntaVista>> = {},
): Promise<Resultado<{ id: string }>> {
  if ((id !== null && !esId(id)) || !vistoYClaveValidos(x)) return DATO_NO_VALIDO;
  const datos = datosJunta(cambios ?? {});
  if (!datos) return DATO_NO_VALIDO;
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_junta", {
    p_junta: id as string,
    p_datos: datos as never,
    p_version: version(versionActual),
    p_visto: x.visto as Json | undefined,
    p_clave: x.clave,
  });
  if (error || typeof data !== "string") return fallo(error);
  return { ok: true, id: data };
}

export async function quitarJunta(
  cliente: ClienteSupabase,
  id: string,
  versionActual?: number | null,
  x: VistoYClave<{ junta: JuntaVista }> = {},
): Promise<Resultado> {
  if (!esId(id) || !vistoYClaveValidos(x)) return DATO_NO_VALIDO;
  const { error } = await cliente.schema("app").rpc("fn_quitar_junta", {
    p_junta: id,
    p_version: version(versionActual),
    p_visto: x.visto as Json | undefined,
    p_clave: x.clave,
  });
  if (error) return fallo(error);
  return { ok: true };
}

export async function pausarColegiada(
  cliente: ClienteSupabase,
  pausar: boolean,
): Promise<Resultado<{ pausada: boolean }>> {
  if (typeof pausar !== "boolean") return DATO_NO_VALIDO;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_pausar_colegiada", { p_pausar: pausar });
  if (error) return fallo(error);
  return { ok: true, pausada: (data as { pausada?: boolean } | null)?.pausada === true };
}

/** «Abrir la carga antes»: la semana que se ve (`proximo`); si ya no es la que sigue, no abre otra. */
export async function abrirCiclo(
  cliente: ClienteSupabase,
  d: { juntaId?: string | null; semana?: string | null } = {},
): Promise<Resultado> {
  if (d.juntaId != null && !esId(d.juntaId)) return DATO_NO_VALIDO;
  if (d.semana != null && !/^\d{4}-\d{2}-\d{2}$/.test(d.semana)) return DATO_NO_VALIDO;
  const { error } = await cliente.schema("app").rpc("fn_abrir_ciclo", {
    ...(d.juntaId ? { p_junta: d.juntaId } : {}),
    ...(d.semana ? { p_semana: d.semana } : {}),
  });
  if (error) return fallo(error);
  return { ok: true };
}

export async function iniciarJunta(
  cliente: ClienteSupabase,
  cicloId: string,
  versionActual?: number | null,
): Promise<Resultado> {
  if (!esId(cicloId)) return DATO_NO_VALIDO;
  const { error } = await cliente
    .schema("app")
    .rpc("fn_iniciar_junta", { p_ciclo: cicloId, p_version: version(versionActual) });
  if (error) return fallo(error);
  return { ok: true };
}

/** «Adelantar» o «retrasar»: la junta a ese instante (ISO; lo arma la pantalla en la zona de la unidad). */
export async function moverJunta(
  cliente: ClienteSupabase,
  cicloId: string,
  juntaEn: string,
  versionActual?: number | null,
  x: VistoYClave<{ junta_en: string }> = {},
): Promise<Resultado> {
  if (
    !esId(cicloId) ||
    typeof juntaEn !== "string" ||
    Number.isNaN(Date.parse(juntaEn)) ||
    !vistoYClaveValidos(x)
  )
    return DATO_NO_VALIDO;
  const { error } = await cliente.schema("app").rpc("fn_mover_junta", {
    p_ciclo: cicloId,
    p_junta_en: new Date(juntaEn).toISOString(),
    p_version: version(versionActual),
    p_visto: x.visto as Json | undefined,
    p_clave: x.clave,
  });
  if (error) return fallo(error);
  return { ok: true };
}

/** Solo el cierre en la base; el enlace público y su envío los pone la acción después. */
export async function cerrarColegiada(
  cliente: ClienteSupabase,
  cicloId: string,
  versionActual?: number | null,
): Promise<Resultado<{ autorizadas: number }>> {
  if (!esId(cicloId)) return DATO_NO_VALIDO;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_cerrar_colegiada", { p_ciclo: cicloId, p_version: version(versionActual) });
  if (error) return fallo(error);
  return {
    ok: true,
    autorizadas: Number((data as { autorizadas?: number } | null)?.autorizadas ?? 0),
  };
}
