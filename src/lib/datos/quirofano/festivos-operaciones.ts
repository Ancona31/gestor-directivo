/**
 * Casos de uso de festivos de Quirófano (0870) con el cliente que se reciba: validan la forma,
 * llaman a la base y traducen su error. No conocen Next (ni cookies ni refresco): las acciones de
 * `src/lib/servidor/quirofano/festivos.ts` les pasan el cliente de la sesión y refrescan. La base
 * decide quién puede (jefe y suplente del servicio anfitrión) y toma la unidad de la sesión.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { esFecha } from "@/lib/dominio/quirofano/dia";
import { festivoDeFabricaEn, NOMBRE_FESTIVO_MAX } from "@/lib/dominio/quirofano/festivos";

export type Hecho = { ok: true; id?: string } | { ok: false; error: string };

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";

function mensaje(error: { code?: string; message?: string } | null): string {
  if (!error) return NO_SE_PUDO;
  const codigo = codigoDeSqlstate(error.code);
  if (codigo === "sin_permiso") return "Solo el jefe del servicio anfitrión o su suplente.";
  if (codigo === "conflicto_version") return "Alguien más lo cambió. Vuelve a cargar.";
  if (codigo === "no_encontrado") return "Ese cambio ya no está. Vuelve a cargar.";
  if (codigo === "dato_invalido") return "Revisa la fecha y el nombre.";
  return NO_SE_PUDO;
}

function limpio(texto: unknown): string {
  return String(texto ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function version(v: number | null | undefined): number | undefined {
  return Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined;
}

/** Apaga un festivo de fábrica. */
export async function quitarFestivo(
  cliente: ClienteSupabase,
  fecha: string,
  versionActual?: number | null,
): Promise<Hecho> {
  if (!esFecha(fecha) || !festivoDeFabricaEn(fecha))
    return { ok: false, error: "Ese día no es festivo de fábrica." };
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_festivo", {
    p_fecha: fecha,
    p_nombre: "",
    p_cambio: "quitado",
    p_version: version(versionActual),
  });
  if (error || !data) return { ok: false, error: mensaje(error) };
  return { ok: true, id: data };
}

/** Un día nuevo, o el nombre de uno de fábrica. */
export async function agregarFestivo(
  cliente: ClienteSupabase,
  fecha: string,
  nombre: string,
  versionActual?: number | null,
): Promise<Hecho> {
  const n = limpio(nombre);
  if (!esFecha(fecha)) return { ok: false, error: "La fecha no es válida." };
  if (n.length < 1 || n.length > NOMBRE_FESTIVO_MAX)
    return { ok: false, error: `El nombre lleva de 1 a ${NOMBRE_FESTIVO_MAX} letras.` };
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_festivo", {
    p_fecha: fecha,
    p_nombre: n,
    p_cambio: "agregado",
    p_version: version(versionActual),
  });
  if (error || !data) return { ok: false, error: mensaje(error) };
  return { ok: true, id: data };
}

/** Vuelve lo de fábrica (o apaga un agregado). */
export async function anularCambioFestivo(
  cliente: ClienteSupabase,
  id: string,
  versionActual: number,
): Promise<Hecho> {
  if (!/^[0-9a-f-]{36}$/i.test(id) || !version(versionActual))
    return { ok: false, error: "Ese cambio ya no está. Vuelve a cargar." };
  const { error } = await cliente
    .schema("app")
    .rpc("fn_anular_festivo", { p_festivo: id, p_version: versionActual });
  if (error) return { ok: false, error: mensaje(error) };
  return { ok: true };
}
