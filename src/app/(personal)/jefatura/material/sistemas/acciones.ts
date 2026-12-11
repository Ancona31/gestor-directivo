"use server";

import { refresh } from "next/cache";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { formatearClave, limpiarTexto, normalizarConsulta } from "@/lib/material/claves";
import {
  CLAVES_JUEGO_MAX,
  detalleSistemaDe,
  filaSistemaDe,
  juegoDe,
  mensajeDeErrorSistemas,
  NOMBRE_JUEGO_MAX,
  NOMBRE_SISTEMA_MAX,
  PARA_MAX,
  prefijosCie9Validos,
  REGION_MAX,
  renglonesValidos,
  type DetalleSistema,
  type FilaSistema,
  type JuegoMaterial,
} from "@/lib/material/sistemas";
import type { Resultado } from "../../acciones";

/**
 * Sistemas de osteosíntesis y juegos completos (Jefatura › Configuración › Material de
 * osteosíntesis; 1032). Solo el jefe o el suplente vigente: aquí se comprueba la sesión y se valida
 * lo que llega; la base vuelve a exigir la jefatura del servicio de la SESIÓN y busca cada id solo
 * dentro de ese servicio. Del cliente nunca llega un servicio ni una unidad.
 */

const SIN_SESION = "Tu sesión de jefe terminó. Vuelve a entrar.";
const NO_LEYO = "No se pudieron leer los sistemas. Vuelve a intentarlo.";
const DATOS = "Datos inválidos. Recarga la página.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function sesion() {
  const cliente = await clienteServidor();
  const jefe = await jefeVigente(cliente).catch(() => null);
  return jefe ? cliente : null;
}
type Cliente = NonNullable<Awaited<ReturnType<typeof sesion>>>;

const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const esVersion = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Búsqueda en el nombre, la región, «para qué se usa» y las piezas (o la clave). */
export async function buscarSistemas(texto: unknown): Promise<Resultado<FilaSistema[]>> {
  const q = normalizarConsulta(texto);
  if (!q) return { ok: true, valor: [] };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { data, error } = await cliente.schema("app").rpc("sistemas_material", { p_texto: q });
  if (error) return { ok: false, error: error.code === "42501" ? SIN_SESION : NO_LEYO };
  return { ok: true, valor: (data ?? []).map((f) => filaSistemaDe(f)) };
}

async function leerDetalle(cliente: Cliente, id: string): Promise<Resultado<DetalleSistema>> {
  const { data, error } = await cliente.schema("app").rpc("sistema_material", { p_id: id });
  if (error) return { ok: false, error: error.code === "42501" ? SIN_SESION : NO_LEYO };
  const fila = data?.[0];
  if (!fila) return { ok: false, error: "Ese sistema no existe en tu servicio." };
  return { ok: true, valor: detalleSistemaDe(fila) };
}

/** Un sistema con sus renglones. */
export async function leerSistema(id: unknown): Promise<Resultado<DetalleSistema>> {
  if (!esId(id)) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  return leerDetalle(cliente, id);
}

export interface CambioSistema {
  nombre: string;
  region: string;
  para: string;
  cie9Prefijos: string[];
  /** Lo que da renglonesParaGuardar (src/lib/material/sistemas.ts). */
  renglones: Record<string, unknown>[];
}

/** Crea (id null) o reemplaza un sistema. Devuelve el sistema como quedó. */
export async function guardarSistema(
  id: unknown,
  cambio: CambioSistema,
  version: unknown,
): Promise<Resultado<DetalleSistema>> {
  if (id !== null && !esId(id)) return { ok: false, error: DATOS };
  if (!esVersion(version)) return { ok: false, error: DATOS };
  if (!cambio || typeof cambio !== "object") return { ok: false, error: DATOS };
  const nombre = typeof cambio.nombre === "string" ? limpiarTexto(cambio.nombre) : "";
  const region = typeof cambio.region === "string" ? limpiarTexto(cambio.region) : "";
  const para = typeof cambio.para === "string" ? limpiarTexto(cambio.para) : "";
  if (nombre.length < 2 || nombre.length > NOMBRE_SISTEMA_MAX)
    return { ok: false, error: `El nombre corto lleva de 2 a ${NOMBRE_SISTEMA_MAX} letras.` };
  if (region.length < 2 || region.length > REGION_MAX)
    return { ok: false, error: "Elige la región." };
  if (para.length > PARA_MAX)
    return { ok: false, error: `«Para qué se usa» lleva hasta ${PARA_MAX} letras.` };
  if (!prefijosCie9Validos(cambio.cie9Prefijos))
    return { ok: false, error: "Revisa los prefijos CIE-9: 79, 79.3 o 79.35, sin repetir." };
  if (!renglonesValidos(cambio.renglones))
    return { ok: false, error: "Prende al menos una pieza o un juego." };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_sistema_material", {
    // Nulo = sistema nuevo.
    p_id: id as string,
    p_nombre: nombre,
    p_region: region,
    p_para: para || (null as unknown as string),
    p_renglones: cambio.renglones as never,
    p_cie9_prefijos: cambio.cie9Prefijos,
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorSistemas(error) };
  refresh();
  return leerDetalle(cliente, data);
}

/** Desactivar (los médicos dejan de verlo) o reactivar. Devuelve el sistema como quedó. */
export async function activarSistema(
  id: unknown,
  activo: unknown,
  version: unknown,
): Promise<Resultado<DetalleSistema>> {
  if (!esId(id) || typeof activo !== "boolean" || !esVersion(version))
    return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_activar_sistema_material", {
    p_id: id,
    p_activo: activo,
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorSistemas(error) };
  refresh();
  return leerDetalle(cliente, id);
}

/** Crea (id null) o reemplaza un juego completo. Devuelve el juego como quedó. */
export async function guardarJuego(
  id: unknown,
  nombre: unknown,
  claves: unknown,
  version: unknown,
): Promise<Resultado<JuegoMaterial>> {
  if (id !== null && !esId(id)) return { ok: false, error: DATOS };
  if (!esVersion(version)) return { ok: false, error: DATOS };
  const n = typeof nombre === "string" ? limpiarTexto(nombre) : "";
  if (n.length < 2 || n.length > NOMBRE_JUEGO_MAX)
    return { ok: false, error: `El nombre del juego lleva de 2 a ${NOMBRE_JUEGO_MAX} letras.` };
  if (!Array.isArray(claves) || claves.length === 0)
    return {
      ok: false,
      error: "Un juego completo no puede quedar vacío: agrégale al menos una pieza.",
    };
  if (claves.length > CLAVES_JUEGO_MAX)
    return { ok: false, error: `Caben hasta ${CLAVES_JUEGO_MAX} piezas por juego.` };
  const lista = claves.map((c) => formatearClave(c));
  if (lista.some((c) => c === null)) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { data, error } = await cliente.schema("app").rpc("fn_guardar_juego_material", {
    p_id: id as string,
    p_nombre: n,
    p_claves: lista as string[],
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorSistemas(error, "juego") };
  refresh();
  const juegos = await cliente.schema("app").rpc("juegos_material");
  const juego = juegos.data?.map((f) => juegoDe(f)).find((j) => j.id === data);
  if (juegos.error || !juego) return { ok: false, error: NO_LEYO };
  return { ok: true, valor: juego };
}

/**
 * Desactivar un juego completo (ya no se ofrece para sistemas nuevos; los que lo llevan lo siguen
 * llevando) o reactivarlo. Devuelve el juego como quedó.
 */
export async function activarJuego(
  id: unknown,
  activo: unknown,
  version: unknown,
): Promise<Resultado<JuegoMaterial>> {
  if (!esId(id) || typeof activo !== "boolean" || !esVersion(version))
    return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_activar_juego_material", {
    p_id: id,
    p_activo: activo,
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorSistemas(error, "juego") };
  refresh();
  const juegos = await cliente.schema("app").rpc("juegos_material");
  const juego = juegos.data?.map((f) => juegoDe(f)).find((j) => j.id === id);
  if (juegos.error || !juego) return { ok: false, error: NO_LEYO };
  return { ok: true, valor: juego };
}
