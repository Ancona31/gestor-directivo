/**
 * Programación oficial (1245–1247): leer la semana, liberar, sacar versión, poner anestesiólogo,
 * completar la cama y traer lo que llevan las hojas. Patrón MCP `(cliente, datos)`, sin Next. Solo
 * moderadores y solo de su hospital: lo decide la base con la sesión.
 */
import type { Json } from "@/tipos/bd";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { huellaDeLoLeido } from "@/lib/datos/en-vivo";
import { leerAlergias } from "@/lib/datos/quirofano/alergias";
import { leerHuellaDeQuirofano } from "@/lib/datos/quirofano/en-vivo";
import { lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import {
  semanaDe,
  type LecturaOficial,
  type PapelOficial,
} from "@/lib/dominio/quirofano/mesa/oficial";
import type { Visto } from "@/lib/dominio/guardado";
import type { ResultadoMesa, Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import { DATOS, esFecha, esId, esTurno, fallo } from "./comun";

const objeto = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const diasValidos = (d: unknown): d is string[] =>
  Array.isArray(d) && d.length >= 1 && d.length <= 20 && d.every(esFecha);

/**
 * La semana de `dia`. Sin él, la de lo que toca liberar; con `semana` (el lunes que se ve en la
 * mesa), esa, salvo que lo que toca caiga en ella. null: la sesión no modera.
 */
export async function leerOficial(
  cliente: ClienteSupabase,
  d: { dia?: string | null; semana?: string | null } = {},
): Promise<LecturaOficial | null> {
  const leer = async (dia: string | null) => {
    const { data, error } = await cliente
      .schema("app")
      .rpc("mesa_oficial", dia ? { p_dia: dia } : {});
    return error || !objeto(data) || !Array.isArray(data.dias)
      ? null
      : (data as unknown as LecturaOficial);
  };
  if (esFecha(d.dia)) return leer(d.dia);
  const l = await leer(null);
  if (!l || !esFecha(d.semana)) return l;
  const semana = semanaDe(d.semana);
  const toca = l.paquete.find((f) => semana.includes(f));
  if (toca) return { ...l, dia: toca };
  return leer(semana[0]);
}

export async function liberarOficial(
  cliente: ClienteSupabase,
  d: { dias: string[] },
): Promise<ResultadoMesa> {
  if (!diasValidos(d?.dias)) return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_mesa_liberar_oficial", { p_dias: d.dias });
  return error ? fallo(error) : { ok: true, avisos: [] };
}

/** «Sacar versión 2» de un día. `version`: la última que se ve en la pantalla. */
export async function sacarVersionOficial(
  cliente: ClienteSupabase,
  d: { dia: string; version: number },
): Promise<ResultadoMesa<{ version: number }>> {
  if (!esFecha(d?.dia) || !Number.isInteger(d.version) || d.version < 1) return DATOS;
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_mesa_version_oficial", { p_dia: d.dia, p_version: d.version });
  if (error) return fallo(error);
  const v = objeto(data) ? Number(data.version) : d.version;
  return { ok: true, avisos: [], version: v };
}

/**
 * Lo que se veía al abrir (1362). A todo el turno se le quita el de cada cirugía: `filas`, el nombre de cada una. A una
 * sola cirugía, o tras enseñar lo que hay: `nombre`.
 */
export interface VistoAnestesiologo {
  nombre?: string | null;
  filas?: Record<string, string | null>;
}

/** De todo un turno (sala y turno) o de una sola cirugía (`programacionId`). Vacío: en blanco. */
export async function ponerAnestesiologo(
  cliente: ClienteSupabase,
  d: {
    fecha: string;
    salaId: string;
    turno: Turno | null;
    programacionId: string | null;
    nombre: string;
    visto?: Visto<VistoAnestesiologo>;
    clave?: string;
  },
): Promise<ResultadoMesa> {
  if (
    (d?.visto !== undefined && !objeto(d.visto)) ||
    (d?.clave !== undefined && !esId(d.clave)) ||
    !esFecha(d?.fecha) ||
    !esId(d.salaId) ||
    (d.turno !== null && !esTurno(d.turno)) ||
    (d.programacionId !== null && !esId(d.programacionId)) ||
    typeof d.nombre !== "string"
  )
    return DATOS;
  const nombre = d.nombre.replace(/\s+/g, " ").trim();
  if (nombre.length > 120) return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_mesa_poner_anestesiologo", {
    p_fecha: d.fecha,
    p_sala: d.salaId,
    // Los nulos tienen sentido en la base (fuera de turno; todo el turno), aunque el tipo generado no.
    p_turno: d.turno as Turno,
    p_programacion: d.programacionId as string,
    p_nombre: nombre,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  return error ? fallo(error) : { ok: true, avisos: [] };
}

/** «Cama 218» o «Externo» de una cirugía de un servicio sin Argus que quedó en blanco. */
export async function ponerProcedencia(
  cliente: ClienteSupabase,
  d: {
    programacionId: string;
    procedencia: string;
    visto?: Visto<{ procedencia: string | null }>;
    clave?: string;
  },
): Promise<ResultadoMesa> {
  if (
    !esId(d?.programacionId) ||
    typeof d.procedencia !== "string" ||
    d.procedencia.length > 40 ||
    (d.visto !== undefined && !objeto(d.visto)) ||
    (d.clave !== undefined && !esId(d.clave))
  )
    return DATOS;
  const { error } = await cliente.schema("app").rpc("fn_mesa_poner_procedencia", {
    p_programacion: d.programacionId,
    p_procedencia: d.procedencia,
    p_visto: d.visto as Json | undefined,
    p_clave: d.clave,
  });
  return error ? fallo(error) : { ok: true, avisos: [] };
}

/** Lo que llevan las hojas. `ver`: la vista previa; sin él queda anotado como impreso. */
export async function leerPapelOficial(
  cliente: ClienteSupabase,
  d: { dias: string[]; version?: number | null; ver?: boolean },
): Promise<ResultadoMesa<{ papel: PapelOficial }>> {
  if (!diasValidos(d?.dias)) return DATOS;
  const { data, error } = await cliente.schema("app").rpc("fn_mesa_papel_oficial", {
    p_dias: d.dias,
    ...(d.version ? { p_version: d.version } : {}),
    p_accion: d.ver ? "ver" : "exportar",
  });
  if (error) return fallo(error);
  if (!objeto(data) || !Array.isArray(data.dias)) return DATOS;
  return { ok: true, avisos: [], papel: data as unknown as PapelOficial };
}

/** Para la pantalla (nunca para la hoja): la RLS devuelve solo las del servicio de quien mira. */
async function conAlergias(cliente: ClienteSupabase, l: LecturaOficial): Promise<LecturaOficial> {
  const alergias = await leerAlergias(
    cliente,
    l.dias.flatMap((d) => (d.filas ?? []).map((f) => f.programacionId)),
    { conAjenas: true },
  );
  return {
    ...l,
    dias: l.dias.map((d) => ({
      ...d,
      filas: (d.filas ?? []).map((f) => ({ ...f, alergias: alergias(f.programacionId) })),
    })),
  };
}

/** Lo de la pantalla: la lectura y la huella en vivo de un rango que cubre esos días. */
export interface CargaOficial {
  lectura: LecturaOficial;
  huella: string | null;
  desde: string;
  hasta: string;
}
export async function cargarOficial(
  cliente: ClienteSupabase,
  d: { dia?: string | null; semana?: string | null },
): Promise<CargaOficial | null> {
  // La huella va ANTES que los datos (como en `carga.ts`): si algo cambia entre las dos, la pantalla
  // queda con la huella vieja y el aviso en vivo trae el cambio. Al revés, lo viejo pasaría por nuevo.
  // Los días exactos los dice la lectura (el paquete puede salirse de la semana): se vigila una semana
  // de más a cada lado y, si aun así no caben (puente largo), se lee otra vez con el rango completo.
  const pedido = esFecha(d.dia) ? d.dia : esFecha(d.semana) ? d.semana : null;
  const lunes = lunesDe(pedido ?? new Date().toISOString().slice(0, 10));
  let desde = sumarDias(lunes, -7);
  let hasta = sumarDias(lunes, 13);
  for (let ultima = false; ; ultima = true) {
    const huella = await leerHuellaDeQuirofano(cliente, desde, hasta);
    const lectura = await leerOficial(cliente, d);
    const primero = lectura?.dias[0]?.fecha;
    const ultimo = lectura?.dias.at(-1)?.fecha;
    if (!lectura || !primero || !ultimo) return null;
    if (ultima || (primero >= desde && ultimo <= hasta))
      return {
        lectura: await conAlergias(cliente, lectura),
        huella: huellaDeLoLeido(cliente, huella),
        desde,
        hasta,
      };
    desde = primero < desde ? primero : desde;
    hasta = ultimo > hasta ? ultimo : hasta;
  }
}
