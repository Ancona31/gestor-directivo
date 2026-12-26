"use server";

import * as casos from "@/lib/datos/material/excel";
import type { Resultado, ResultadoConChoque } from "@/lib/datos/material/comun";
import type { Visto } from "@/lib/dominio/guardado";
import type { CambioProveedor } from "@/lib/material/cambios";
import type { ElementoCotejo, PreciosVistos, ResumenCarga } from "@/lib/material/cotejo";
import type { AcomodoGuardado } from "@/lib/material/excel";
import type { PedidoQueCambia } from "@/lib/material/pedido";
import { conJefe } from "../_comun/conJefe";

/**
 * El Excel del contrato (el archivo nunca llega aquí): solo el jefe o su suplente. La validación, la base y los errores viven en
 * `@/lib/datos/material/excel`; la base vuelve a exigir la jefatura.
 */

/** La base compara los renglones contra el catálogo nacional, con las decisiones de hasta ahora. */
export async function cotejarExcel(
  contratoId: unknown,
  renglones: unknown,
  decisiones: unknown,
): Promise<Resultado<{ elementos: ElementoCotejo[]; precios: PreciosVistos }>> {
  return conJefe((cliente) => casos.cotejarExcel(cliente, contratoId, renglones, decisiones));
}

/** Antes de aplicar: qué pedidos abiertos cambiarían (no queda nada hecho). */
export async function ensayarExcel(
  contratoId: unknown,
  version: unknown,
  archivo: unknown,
  renglones: unknown,
  decisiones: unknown,
): Promise<Resultado<PedidoQueCambia[]>> {
  return conJefe((cliente) =>
    casos.ensayarExcel(cliente, contratoId, version, archivo, renglones, decisiones),
  );
}

/**
 * Aplica el Excel, todo o nada, solo si no queda nada por decidir. `idempotencia`: la misma por
 * intento (un doble toque o un reintento devuelve la misma carga).
 */
export async function aplicarExcel(
  contratoId: unknown,
  version: unknown,
  idempotencia: unknown,
  archivo: unknown,
  renglones: unknown,
  decisiones: unknown,
  visto: Visto<PreciosVistos>,
): Promise<
  ResultadoConChoque<{ carga: ResumenCarga; repetido: boolean; cambios?: CambioProveedor[] }>
> {
  return conJefe((cliente) =>
    casos.aplicarExcel(
      cliente,
      contratoId,
      version,
      idempotencia,
      archivo,
      renglones,
      decisiones,
      visto,
    ),
  );
}

/** Deja el contrato (y los de otros proveedores que se tocaron) como antes de la carga. */
export async function deshacerCarga(id: unknown, version: unknown): Promise<Resultado<number>> {
  return conJefe((cliente) => casos.deshacerCarga(cliente, id, version));
}

/** El acomodo de columnas que se usó la última vez con esta empresa (o null). */
export async function leerAcomodo(empresaId: unknown): Promise<Resultado<AcomodoGuardado | null>> {
  return conJefe((cliente) => casos.leerAcomodo(cliente, empresaId));
}
