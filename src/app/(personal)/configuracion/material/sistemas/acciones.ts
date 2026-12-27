"use server";

import * as casos from "@/lib/datos/material/sistemas";
import type { CambioSistema, GuardadoDe } from "@/lib/datos/material/sistemas";
import type { ConVisto, Resultado } from "@/lib/datos/material/comun";
import type {
  DetalleSistema,
  FilaSistema,
  JuegoMaterial,
  VistoJuego,
  VistoSistema,
} from "@/lib/material/sistemas";
import { conJefe } from "../_comun/conJefe";

/**
 * Sistemas y juegos completos: solo el jefe o su suplente. La validación, la base y los errores viven en
 * `@/lib/datos/material/sistemas`; la base vuelve a exigir la jefatura.
 */

/** Búsqueda en el nombre, la región, «para qué se usa» y las piezas (o la clave). */
export async function buscarSistemas(texto: unknown): Promise<Resultado<FilaSistema[]>> {
  return conJefe((cliente) => casos.buscarSistemas(cliente, texto));
}

/** Un sistema con sus renglones. */
export async function leerSistema(id: unknown): Promise<Resultado<DetalleSistema>> {
  return conJefe((cliente) => casos.leerSistema(cliente, id));
}

/** Crea (id null) o reemplaza un sistema. Devuelve el sistema como quedó. */
export async function guardarSistema(
  id: unknown,
  cambio: CambioSistema,
  version: unknown,
  guardado: GuardadoDe<VistoSistema>,
): Promise<Resultado<DetalleSistema>> {
  return conJefe((cliente) => casos.guardarSistema(cliente, id, cambio, version, guardado));
}

/** Desactivar (los médicos dejan de verlo) o reactivar. Devuelve el sistema como quedó. */
export async function activarSistema(
  id: unknown,
  activo: unknown,
  version: unknown,
  guardado: ConVisto<{ activo: boolean }>,
): Promise<Resultado<DetalleSistema>> {
  return conJefe((cliente) => casos.activarSistema(cliente, id, activo, version, guardado));
}

/** Crea (id null) o reemplaza un juego completo. Devuelve el juego como quedó. */
export async function guardarJuego(
  id: unknown,
  nombre: unknown,
  claves: unknown,
  version: unknown,
  guardado: GuardadoDe<VistoJuego>,
): Promise<Resultado<JuegoMaterial>> {
  return conJefe((cliente) => casos.guardarJuego(cliente, id, nombre, claves, version, guardado));
}

/**
 * Desactivar un juego completo (ya no se ofrece para sistemas nuevos; los que lo llevan lo siguen
 * llevando) o reactivarlo. Devuelve el juego como quedó.
 */
export async function activarJuego(
  id: unknown,
  activo: unknown,
  version: unknown,
  guardado: ConVisto<{ activo: boolean }>,
): Promise<Resultado<JuegoMaterial>> {
  return conJefe((cliente) => casos.activarJuego(cliente, id, activo, version, guardado));
}
