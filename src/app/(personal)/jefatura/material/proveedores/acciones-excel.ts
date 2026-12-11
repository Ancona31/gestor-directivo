"use server";

import { refresh } from "next/cache";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { cambioProveedorDe, type CambioProveedor } from "@/lib/material/cambios";
import {
  decisionesValidas,
  elementoDe,
  resumenCargaDe,
  type ElementoCotejo,
  type ResumenCarga,
} from "@/lib/material/cotejo";
import { acomodoGuardadoDe, renglonesValidos, type AcomodoGuardado } from "@/lib/material/excel";
import type { Resultado } from "../../acciones";

/**
 * Subir el Excel del contrato y cotejarlo (Jefatura › Configuración › Material de osteosíntesis;
 * 1040–1042). El archivo NUNCA llega aquí: el navegador lo lee y manda solo los renglones que la
 * jefatura confirmó. Solo el jefe o el suplente vigente: aquí se comprueba la sesión y se valida
 * lo que llega; la base vuelve a exigir la jefatura del servicio de la SESIÓN, vuelve a cotejar
 * (no confía en la pantalla) y busca cada id solo dentro de ese servicio.
 */

const SIN_SESION = "Tu sesión de jefe terminó. Vuelve a entrar.";
const DATOS = "Datos inválidos. Recarga la página.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const esVersion = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0;

async function sesion() {
  const cliente = await clienteServidor();
  const jefe = await jefeVigente(cliente).catch(() => null);
  return jefe ? cliente : null;
}

function mensaje(error: { code?: string; message?: string; hint?: string }): string {
  switch (error.code) {
    case "42501":
      return "Solo el jefe del servicio o su suplente suben contratos. Si lo eres, vuelve a entrar.";
    case "40001":
      return error.message?.startsWith("Este contrato cambió")
        ? `${error.message}.`
        : "Alguien cambió este contrato al mismo tiempo. Vuelve a abrirlo y revisa.";
    case "22023":
      return error.message ? `${error.message.replace(/\.$/, "")}.` : "Revisa los datos.";
    default:
      return "No se pudo. Vuelve a intentarlo.";
  }
}

/** La base compara los renglones contra el catálogo nacional, con las decisiones de hasta ahora. */
export async function cotejarExcel(
  contratoId: unknown,
  renglones: unknown,
  decisiones: unknown,
): Promise<Resultado<ElementoCotejo[]>> {
  const lista = renglonesValidos(renglones);
  const dec = decisionesValidas(decisiones);
  if (!esId(contratoId) || !lista || !dec) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { data, error } = await cliente.schema("app").rpc("cotejo_excel_material", {
    p_contrato: contratoId,
    p_renglones: lista as never,
    p_decisiones: dec as never,
  });
  if (error) return { ok: false, error: mensaje(error) };
  return { ok: true, valor: (data ?? []).map((f) => elementoDe(f)) };
}

export interface ArchivoAplicado {
  nombre: string;
  hoja: string;
  filaEncabezado: number;
  acomodo: AcomodoGuardado;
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
): Promise<Resultado<{ carga: ResumenCarga; repetido: boolean; cambios?: CambioProveedor[] }>> {
  const lista = renglonesValidos(renglones);
  const dec = decisionesValidas(decisiones);
  if (!esId(contratoId) || !esVersion(version) || !esId(idempotencia) || !lista || !dec)
    return { ok: false, error: DATOS };
  const a = archivo as Partial<ArchivoAplicado> | null;
  const acomodo = acomodoGuardadoDe(a?.acomodo);
  if (
    !a ||
    typeof a.nombre !== "string" ||
    !a.nombre.trim() ||
    a.nombre.length > 200 ||
    typeof a.hoja !== "string" ||
    !a.hoja.trim() ||
    a.hoja.length > 120 ||
    typeof a.filaEncabezado !== "number" ||
    !Number.isInteger(a.filaEncabezado) ||
    a.filaEncabezado < 1 ||
    !acomodo
  )
    return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const app = cliente.schema("app");
  const { data, error } = await app.rpc("fn_aplicar_excel_material", {
    p_contrato: contratoId,
    p_version: version,
    p_idempotencia: idempotencia,
    p_archivo: {
      nombre: a.nombre.trim(),
      hoja: a.hoja,
      fila_encabezado: a.filaEncabezado,
      acomodo,
    } as never,
    p_renglones: lista as never,
    p_decisiones: dec as never,
  });
  if (error) return { ok: false, error: mensaje(error) };
  const hecho = data?.[0];
  if (!hecho) return { ok: false, error: "No se pudo. Vuelve a intentarlo." };
  refresh();
  const [carga, cambios] = await Promise.all([
    app.rpc("carga_excel_material", { p_id: hecho.importacion_id }),
    // Qué claves cambiaron de proveedor con esta carga (1052); en un doble envío, nada nuevo.
    hecho.repetido
      ? Promise.resolve({ data: [], error: null })
      : app.rpc("cambios_proveedor_material", { p_contrato: contratoId }),
  ]);
  const fila = carga.data?.[0];
  if (carga.error || !fila)
    return { ok: false, error: "Se aplicó, pero no se pudo leer el resumen. Recarga la página." };
  return {
    ok: true,
    valor: {
      carga: resumenCargaDe(fila),
      repetido: hecho.repetido,
      cambios: cambios.error ? [] : (cambios.data ?? []).map((f) => cambioProveedorDe(f)),
    },
  };
}

/** Deja el contrato (y los de otros proveedores que se tocaron) como antes de la carga. */
export async function deshacerCarga(id: unknown, version: unknown): Promise<Resultado<number>> {
  if (!esId(id) || !esVersion(version)) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { data, error } = await cliente.schema("app").rpc("fn_deshacer_excel_material", {
    p_importacion: id,
    p_version: version,
  });
  if (error) return { ok: false, error: mensaje(error) };
  refresh();
  return { ok: true, valor: data };
}

/** El acomodo de columnas que se usó la última vez con esta empresa (o null). */
export async function leerAcomodo(empresaId: unknown): Promise<Resultado<AcomodoGuardado | null>> {
  if (!esId(empresaId)) return { ok: false, error: DATOS };
  const cliente = await sesion();
  if (!cliente) return { ok: false, error: SIN_SESION };
  const { data, error } = await cliente
    .schema("app")
    .rpc("acomodo_excel_material", { p_empresa: empresaId });
  if (error) return { ok: false, error: mensaje(error) };
  return { ok: true, valor: acomodoGuardadoDe(data) };
}
