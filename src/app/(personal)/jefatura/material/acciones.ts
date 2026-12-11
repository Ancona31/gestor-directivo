"use server";

import { refresh } from "next/cache";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import {
  consultaSuficiente,
  esCategoria,
  formatearClave,
  mensajeDeErrorMaterial,
  normalizarConsulta,
  otrosNombresValidos,
  validarNombreCorto,
} from "@/lib/material/claves";
import {
  fichaDeFila,
  resultadoDeFila,
  type FichaClave,
  type ResultadoClave,
} from "@/lib/material/lectura";
import type { Resultado } from "../acciones";

/**
 * Catálogo de claves de material (Jefatura › Configuración › Material de osteosíntesis; 1022).
 * Solo el jefe o el suplente vigente: aquí se comprueba la sesión y se valida lo que llega; la base
 * vuelve a exigir la jefatura del servicio de la SESIÓN (app.exigir_jefatura_de_material). Del
 * cliente solo llegan la clave y el cambio; nunca un servicio, una unidad ni un id de fila.
 */

const SIN_SESION = "Tu sesión de jefe terminó. Vuelve a entrar.";
const NO_LEYO = "No se pudo leer el catálogo. Vuelve a intentarlo.";
/** Una búsqueda trae hasta 50; una categoría entera cabe en 100 (la mayor tiene 84). */
const LIMITE_BUSQUEDA = 50;
const LIMITE_CATEGORIA = 100;

async function sesion() {
  const cliente = await clienteServidor();
  const jefe = await jefeVigente(cliente).catch(() => null);
  return jefe ? cliente : null;
}

/** Búsqueda en lenguaje ortopédico (o una categoría entera si no hay texto). */
export async function buscarClaves(
  texto: unknown,
  categoria: unknown = null,
): Promise<Resultado<ResultadoClave[]>> {
  const q = normalizarConsulta(texto);
  const cat = categoria === null || categoria === undefined ? null : categoria;
  if (cat !== null && !esCategoria(cat)) return { ok: false, error: "Categoría desconocida." };
  if (!cat && !consultaSuficiente(q)) return { ok: true, valor: [] };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { data, error } = await cliente.schema("app").rpc("buscar_claves_material", {
    p_texto: q,
    p_categoria: cat ?? undefined,
    p_limite: cat && !q ? LIMITE_CATEGORIA : LIMITE_BUSQUEDA,
  });
  if (error) return { ok: false, error: error.code === "42501" ? SIN_SESION : NO_LEYO };
  return { ok: true, valor: (data ?? []).map((f) => resultadoDeFila(f)) };
}

async function leerFicha(
  cliente: NonNullable<Awaited<ReturnType<typeof sesion>>>,
  clave: string,
): Promise<Resultado<FichaClave>> {
  const { data, error } = await cliente.schema("app").rpc("clave_material", { p_clave: clave });
  if (error) return { ok: false, error: error.code === "42501" ? SIN_SESION : NO_LEYO };
  const fila = data?.[0];
  if (!fila) return { ok: false, error: "Esa clave no está en el catálogo." };
  return { ok: true, valor: fichaDeFila(fila) };
}

/** La ficha de una clave (con o sin puntos). */
export async function fichaDeClave(clave: unknown): Promise<Resultado<FichaClave>> {
  const c = formatearClave(clave);
  if (!c) return { ok: false, error: "Esa clave no tiene 10 dígitos." };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  return leerFicha(cliente, c);
}

export interface CambioClave {
  /** null o "" = el de fábrica. */
  nombreCorto: string | null;
  /** null = los de fábrica; [] = ninguno. */
  otrosNombres: string[] | null;
  oculta: boolean;
}

/** Nombre corto y otros nombres del servicio para una clave. Devuelve la ficha nueva. */
export async function guardarClave(
  clave: unknown,
  cambio: CambioClave,
  version: unknown,
): Promise<Resultado<FichaClave>> {
  const c = formatearClave(clave);
  if (!c) return { ok: false, error: "Esa clave no tiene 10 dígitos." };
  if (typeof version !== "number" || !Number.isInteger(version) || version < 0)
    return { ok: false, error: "Datos inválidos. Recarga la página." };
  if (!cambio || typeof cambio !== "object" || typeof cambio.oculta !== "boolean")
    return { ok: false, error: "Datos inválidos. Recarga la página." };
  const nombre = validarNombreCorto(
    typeof cambio.nombreCorto === "string" ? cambio.nombreCorto : "",
  );
  if (!nombre.ok) return { ok: false, error: nombre.error };
  if (cambio.otrosNombres !== null && !otrosNombresValidos(cambio.otrosNombres))
    return { ok: false, error: "Revisa los otros nombres: de 2 a 60 letras, sin repetir." };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_editar_clave_material", {
    p_clave: c,
    // La base guarda nulo lo vacío (= el de fábrica).
    p_nombre_corto: nombre.valor ?? "",
    p_otros_nombres: cambio.otrosNombres as string[],
    p_oculta: cambio.oculta,
    p_version: version,
  });
  if (error) return { ok: false, error: mensajeDeErrorMaterial(error) };
  refresh();
  return leerFicha(cliente, c);
}

/** «Es la misma pieza que…» (misma) o quitarla (distinta). Devuelve la ficha nueva de `clave`. */
export async function marcarEquivalencia(
  clave: unknown,
  otra: unknown,
  veredicto: unknown,
): Promise<Resultado<FichaClave>> {
  const a = formatearClave(clave);
  const b = formatearClave(otra);
  if (!a || !b) return { ok: false, error: "Esa clave no tiene 10 dígitos." };
  if (a === b) return { ok: false, error: "Una clave no es equivalente de sí misma." };
  if (veredicto !== "misma" && veredicto !== "distinta")
    return { ok: false, error: "Datos inválidos. Recarga la página." };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { error } = await cliente.schema("app").rpc("fn_marcar_equivalencia", {
    p_clave_a: a,
    p_clave_b: b,
    p_veredicto: veredicto,
  });
  if (error) return { ok: false, error: mensajeDeErrorMaterial(error) };
  refresh();
  return leerFicha(cliente, a);
}
