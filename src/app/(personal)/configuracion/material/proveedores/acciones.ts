"use server";

import * as casos from "@/lib/datos/material/contratos";
import type { GrupoConCambios } from "@/lib/datos/material/contratos";
import type { ConVisto, Resultado } from "@/lib/datos/material/comun";
import type {
  DatosContrato,
  DatosProveedor,
  FichaEmpresa,
  GrupoContrato,
  GrupoDisponible,
  VistoContrato,
  VistoEmpresa,
} from "@/lib/material/contratos";
import type { PedidoQueCambia } from "@/lib/material/pedido";
import { conJefe } from "../_comun/conJefe";

/**
 * Proveedores y contratos: solo el jefe o su suplente. La validación, la base y los errores viven en
 * `@/lib/datos/material/contratos`; la base vuelve a exigir la jefatura.
 */

/** La ficha de un proveedor: sus contratos con grupos y extensiones, y quién tiene acceso. */
export async function leerFichaEmpresa(id: unknown): Promise<Resultado<FichaEmpresa>> {
  return conJefe((cliente) => casos.leerFichaEmpresa(cliente, id));
}

/** Un grupo del contrato con sus claves y precios (null si ya no está). */
export async function leerGrupo(id: unknown): Promise<Resultado<GrupoContrato | null>> {
  return conJefe((cliente) => casos.leerGrupo(cliente, id));
}

/**
 * Los grupos que ya existen en algún contrato, con quién los trae en esas fechas (para «Agregar
 * grupos a mano» y el aviso «Ese grupo ya tiene proveedor»). Sin fechas: las del contrato.
 */
export async function leerGruposDisponibles(
  desde: unknown,
  hasta: unknown,
  contratoId: unknown,
): Promise<Resultado<GrupoDisponible[]>> {
  return conJefe((cliente) => casos.leerGruposDisponibles(cliente, desde, hasta, contratoId));
}

/**
 * El embudo completo, todo o nada: proveedor nuevo (empresaId null) o uno que ya existe, su
 * contrato y los grupos a mano. Devuelve la ficha del proveedor como quedó.
 */
export async function agregarContrato(
  empresaId: unknown,
  proveedor: DatosProveedor | null,
  contrato: DatosContrato,
  grupos: unknown,
  clave: string,
): Promise<Resultado<FichaEmpresa>> {
  return conJefe((cliente) =>
    casos.agregarContrato(cliente, empresaId, proveedor, contrato, grupos, clave),
  );
}

/** Nombre y contacto del proveedor. */
export async function guardarEmpresa(
  id: unknown,
  datos: DatosProveedor,
  version: unknown,
  guardado: ConVisto<VistoEmpresa>,
): Promise<Resultado<FichaEmpresa>> {
  return conJefe((cliente) => casos.guardarEmpresa(cliente, id, datos, version, guardado));
}

/** Ligar una cuenta de proveedor con esta empresa, o quitarla (ligar = false). */
export async function ligarPersona(
  empresaId: unknown,
  personaId: unknown,
  ligar: unknown,
  guardado: ConVisto<{ empresa: string | null }>,
): Promise<Resultado<FichaEmpresa>> {
  return conJefe((cliente) => casos.ligarPersona(cliente, empresaId, personaId, ligar, guardado));
}

/** Número, año, vigencia, partida y montos de un contrato. */
export async function guardarContrato(
  id: unknown,
  empresaId: unknown,
  datos: DatosContrato,
  version: unknown,
  guardado: ConVisto<VistoContrato>,
): Promise<Resultado<FichaEmpresa>> {
  return conJefe((cliente) =>
    casos.guardarContrato(cliente, id, empresaId, datos, version, guardado),
  );
}

/** Antes de guardar un contrato: qué pedidos abiertos cambiarían (no queda nada hecho). */
export async function ensayarContrato(
  empresaId: unknown,
  proveedor: DatosProveedor | null,
  contrato: DatosContrato,
  grupos: unknown,
): Promise<Resultado<PedidoQueCambia[]>> {
  return conJefe((cliente) =>
    casos.ensayarContrato(cliente, empresaId, proveedor, contrato, grupos),
  );
}

/** Lo mismo antes de agregar grupos o de «Pasarlo a este proveedor». */
export async function ensayarGrupos(
  contratoId: unknown,
  grupos: unknown,
  version: unknown,
): Promise<Resultado<PedidoQueCambia[]>> {
  return conJefe((cliente) => casos.ensayarGrupos(cliente, contratoId, grupos, version));
}

/** Grupos a mano en un contrato que ya existe (o piezas a un grupo que ya está, por su nombre). */
export async function agregarGrupos(
  contratoId: unknown,
  empresaId: unknown,
  grupos: unknown,
  version: unknown,
  clave: string,
): Promise<Resultado<FichaEmpresa>> {
  return conJefe((cliente) =>
    casos.agregarGrupos(cliente, contratoId, empresaId, grupos, version, clave),
  );
}

/** Agrega claves (sin precio) a un grupo; devuelve el grupo como quedó. */
export async function agregarClavesAGrupo(
  grupoId: unknown,
  claves: unknown,
  clave: string,
): Promise<Resultado<GrupoContrato | null>> {
  return conJefe((cliente) => casos.agregarClavesAGrupo(cliente, grupoId, claves, clave));
}

/** Quitar un grupo del contrato (sus claves dejan de estar; nada se borra). */
export async function quitarGrupo(
  grupoId: unknown,
  empresaId: unknown,
  version: unknown,
  guardado: ConVisto<{ claves: string[] }>,
): Promise<Resultado<FichaEmpresa>> {
  return conJefe((cliente) => casos.quitarGrupo(cliente, grupoId, empresaId, version, guardado));
}

/** Mover una pieza a otro grupo del mismo contrato. Devuelve el grupo de donde salió. */
export async function moverClave(
  filaId: unknown,
  grupoDestino: unknown,
  grupoActual: unknown,
  version: unknown,
  guardado: ConVisto<{ grupo: string }>,
): Promise<Resultado<GrupoContrato | null>> {
  return conJefe((cliente) =>
    casos.moverClave(cliente, filaId, grupoDestino, grupoActual, version, guardado),
  );
}

/** Precio unitario sin IVA de una clave contratada (null = sin precio). */
export async function ponerPrecio(
  filaId: unknown,
  precio: unknown,
  version: unknown,
  guardado: ConVisto<{ precio: number | null }>,
): Promise<Resultado<number>> {
  return conJefe((cliente) => casos.ponerPrecio(cliente, filaId, precio, version, guardado));
}

/** Anotar una extensión (desde, dinero autorizado sin IVA, nota). */
export async function anotarExtension(
  contratoId: unknown,
  empresaId: unknown,
  desde: unknown,
  monto: unknown,
  nota: unknown,
  clave: unknown,
): Promise<Resultado<FichaEmpresa>> {
  return conJefe((cliente) =>
    casos.anotarExtension(cliente, contratoId, empresaId, desde, monto, nota, clave),
  );
}

/** Quitar una extensión anotada por error (queda anulada, no se borra). */
export async function anularExtension(
  id: unknown,
  empresaId: unknown,
  version: unknown,
): Promise<Resultado<FichaEmpresa>> {
  return conJefe((cliente) => casos.anularExtension(cliente, id, empresaId, version));
}

/**
 * Desactivar o reactivar un proveedor (nada se borra). La base no lo desactiva si tiene un contrato
 * vigente, en extensión o por empezar.
 */
export async function activarEmpresa(
  id: unknown,
  activo: unknown,
  version: unknown,
  guardado: ConVisto<{ activo: boolean }>,
): Promise<Resultado<FichaEmpresa>> {
  return conJefe((cliente) => casos.activarEmpresa(cliente, id, activo, version, guardado));
}

/**
 * Desactivar un contrato (desde hoy ya no trae nada; lo de antes se queda) o reactivarlo. Devuelve
 * la ficha con lo que cambió de proveedor.
 */
export async function activarContrato(
  contratoId: unknown,
  empresaId: unknown,
  activo: unknown,
  version: unknown,
  guardado: ConVisto<{ activo: boolean }>,
): Promise<Resultado<FichaEmpresa>> {
  return conJefe((cliente) =>
    casos.activarContrato(cliente, contratoId, empresaId, activo, version, guardado),
  );
}

/**
 * Quitar una sola clave del grupo desde hoy (quitar = true) o volver a ponerla. version: la del
 * CONTRATO. Devuelve el grupo como quedó y lo que cambió de proveedor.
 */
export async function quitarClave(
  filaId: unknown,
  grupoId: unknown,
  quitar: unknown,
  version: unknown,
  guardado: ConVisto<{ en_contrato: boolean }>,
): Promise<Resultado<GrupoConCambios>> {
  return conJefe((cliente) =>
    casos.quitarClave(cliente, filaId, grupoId, quitar, version, guardado),
  );
}
