"use server";

import * as casos from "@/lib/datos/material/claves";
import type {
  CambioClave,
  ClaveGuardada,
  EquivalenciaGuardada,
  Veredicto,
  VistoClave,
} from "@/lib/datos/material/claves";
import type { ConVisto, Resultado } from "@/lib/datos/material/comun";
import type { ClaveParecida, FichaClave, ResultadoClave } from "@/lib/material/lectura";
import { conJefe } from "./_comun/conJefe";

/**
 * Catálogo de claves: solo el jefe o su suplente. La validación, la base y los errores viven en
 * `@/lib/datos/material/claves`; la base vuelve a exigir la jefatura.
 */

/** Búsqueda en lenguaje ortopédico (o una categoría entera si no hay texto). */
export async function buscarClaves(
  texto: unknown,
  categoria: unknown = null,
): Promise<Resultado<ResultadoClave[]>> {
  return conJefe((cliente) => casos.buscarClaves(cliente, texto, categoria));
}

/** La ficha de una clave (con o sin puntos). */
export async function fichaDeClave(clave: unknown): Promise<Resultado<FichaClave>> {
  return conJefe((cliente) => casos.fichaDeClave(cliente, clave));
}

/** Nombre corto y otros nombres del servicio para una clave. Devuelve la ficha nueva. */
export async function guardarClave(
  clave: unknown,
  cambio: CambioClave,
  version: unknown,
  guardado: ConVisto<VistoClave>,
): Promise<Resultado<ClaveGuardada>> {
  return conJefe((cliente) => casos.guardarClave(cliente, clave, cambio, version, guardado));
}

/** «Es la misma pieza que…» (misma) o quitarla (distinta). Devuelve la ficha nueva de `clave`. */
export async function marcarEquivalencia(
  clave: unknown,
  otra: unknown,
  veredicto: unknown,
  guardado: ConVisto<{ veredicto: Veredicto | null }>,
): Promise<Resultado<EquivalenciaGuardada>> {
  return conJefe((cliente) => casos.marcarEquivalencia(cliente, clave, otra, veredicto, guardado));
}

/** Lo que ya existe y se parece a la clave que se quiere agregar. */
export async function clavesParecidas(
  clave: unknown,
  descripcion: unknown,
): Promise<Resultado<ClaveParecida[]>> {
  return conJefe((cliente) => casos.clavesParecidas(cliente, clave, descripcion));
}

/** Agrega una clave propia del servicio. */
export async function agregarClavePropia(
  clave: unknown,
  descripcion: unknown,
  vistas: unknown,
  guardado: unknown,
): Promise<Resultado<{ clave: string }>> {
  return conJefe((cliente) =>
    casos.agregarClavePropia(cliente, clave, descripcion, vistas, guardado),
  );
}

/** «Deshacer» recién agregada. */
export async function deshacerClavePropia(clave: unknown): Promise<Resultado<undefined>> {
  return conJefe((cliente) => casos.deshacerClavePropia(cliente, clave));
}
