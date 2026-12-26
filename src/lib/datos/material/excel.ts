import { codigoDeSqlstate, type ErrorDeBase } from "@/lib/datos/errores";
import { choqueDeError, type Visto } from "@/lib/dominio/guardado";
import { cambioProveedorDe, type CambioProveedor } from "@/lib/material/cambios";
import {
  decisionesValidas,
  elementoDe,
  resumenCargaDe,
  type ElementoCotejo,
  type PreciosVistos,
  type ResumenCarga,
} from "@/lib/material/cotejo";
import { acomodoGuardadoDe, renglonesValidos, type AcomodoGuardado } from "@/lib/material/excel";
import type { PedidoQueCambia } from "@/lib/material/pedido";
import {
  bien,
  DATOS,
  escrito,
  esId,
  esVersion,
  fallo,
  lectura,
  mal,
  type ClienteSupabase,
  type ResultadoConChoque,
  type Salida,
} from "./comun";
import { pedidosQueCambian } from "./pedido";

/**
 * Subir el Excel del contrato y cotejarlo (Configuración › Material;
 * 1276–1278). El archivo NUNCA llega aquí: el navegador lo lee y manda solo los renglones que la
 * jefatura confirmó. Solo el jefe o el suplente vigente: la acción comprueba la sesión; aquí se valida
 * lo que llega; la base vuelve a exigir la jefatura del servicio de la SESIÓN, vuelve a cotejar
 * (no confía en la pantalla) y busca cada id solo dentro de ese servicio.
 */

function mensaje(error: ErrorDeBase): string {
  switch (codigoDeSqlstate(error.code)) {
    case "sin_permiso":
      return "Solo el jefe del servicio o su suplente suben contratos. Si lo eres, vuelve a entrar.";
    case "conflicto_version":
      return error.message?.startsWith("Este contrato cambió")
        ? `${error.message}.`
        : "Alguien cambió este contrato al mismo tiempo. Vuelve a abrirlo y revisa.";
    case "dato_invalido":
      return error.message ? `${error.message.replace(/\.$/, "")}.` : "Revisa los datos.";
    default:
      return "No se pudo. Vuelve a intentarlo.";
  }
}

/** La base compara los renglones contra el catálogo nacional, con las decisiones de hasta ahora. */
export async function cotejarExcel(
  cliente: ClienteSupabase,
  contratoId: unknown,
  renglones: unknown,
  decisiones: unknown,
): Promise<Salida<{ elementos: ElementoCotejo[]; precios: PreciosVistos }>> {
  const lista = renglonesValidos(renglones);
  const dec = decisionesValidas(decisiones);
  if (!esId(contratoId) || !lista || !dec) return mal(DATOS);
  const app = cliente.schema("app");
  // Los precios de hoy: al aplicar, el Excel no pisa el que alguien ponga después de esto (1455).
  const [precios, cotejo] = await Promise.all([
    app.rpc("precios_contrato_material", { p_contrato: contratoId }),
    app.rpc("cotejo_excel_material", {
      p_contrato: contratoId,
      p_renglones: lista as never,
      p_decisiones: dec as never,
    }),
  ]);
  const error = cotejo.error ?? precios.error;
  if (error) return fallo(error, mensaje(error));
  return lectura({
    ok: true,
    valor: {
      elementos: (cotejo.data ?? []).map((f) => elementoDe(f)),
      precios: (precios.data ?? {}) as PreciosVistos,
    },
  });
}

export interface ArchivoAplicado {
  nombre: string;
  hoja: string;
  filaEncabezado: number;
  acomodo: AcomodoGuardado;
}

/** Lo que recibe app.fn_aplicar_excel_material, ya validado; null = datos inválidos. */
function datosDeCarga(
  contratoId: unknown,
  version: unknown,
  archivo: unknown,
  renglones: unknown,
  decisiones: unknown,
) {
  const lista = renglonesValidos(renglones);
  const dec = decisionesValidas(decisiones);
  if (!esId(contratoId) || !esVersion(version) || !lista || !dec) return null;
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
    return null;
  return {
    contrato_id: contratoId,
    version,
    archivo: {
      nombre: a.nombre.trim(),
      hoja: a.hoja,
      fila_encabezado: a.filaEncabezado,
      acomodo,
    },
    renglones: lista,
    decisiones: dec,
  };
}

/** Qué pedidos abiertos cambiarían al aplicar el Excel (1286); no queda nada hecho. */
export async function ensayarExcel(
  cliente: ClienteSupabase,
  contratoId: unknown,
  version: unknown,
  archivo: unknown,
  renglones: unknown,
  decisiones: unknown,
): Promise<Salida<PedidoQueCambia[]>> {
  const d = datosDeCarga(contratoId, version, archivo, renglones, decisiones);
  if (!d) return mal(DATOS);
  const r = await pedidosQueCambian(cliente, { accion: "excel", datos: d });
  if (r.error) return fallo(r.error, mensaje(r.error));
  return lectura({ ok: true, valor: r.pedidos });
}

/**
 * Aplica el Excel, todo o nada, solo si no queda nada por decidir. `idempotencia`: la misma por
 * intento (un doble toque o un reintento devuelve la misma carga). `visto`: los precios al cotejar.
 */
export async function aplicarExcel(
  cliente: ClienteSupabase,
  contratoId: unknown,
  version: unknown,
  idempotencia: unknown,
  archivo: unknown,
  renglones: unknown,
  decisiones: unknown,
  visto?: Visto<PreciosVistos> | null,
): Promise<{
  resultado: ResultadoConChoque<{
    carga: ResumenCarga;
    repetido: boolean;
    cambios?: CambioProveedor[];
  }>;
  refrescar: boolean;
}> {
  const d = datosDeCarga(contratoId, version, archivo, renglones, decisiones);
  if (!d || !esId(idempotencia)) return mal(DATOS);
  const app = cliente.schema("app");
  const { data, error } = await app.rpc("fn_aplicar_excel_material", {
    p_contrato: d.contrato_id,
    p_version: d.version,
    p_idempotencia: idempotencia,
    p_archivo: d.archivo as never,
    p_renglones: d.renglones as never,
    p_decisiones: d.decisiones as never,
    p_visto: visto ?? undefined,
  });
  const choque = error && choqueDeError(error);
  if (choque)
    return {
      resultado: { ok: false, error: "Alguien cambió un precio después del cotejo.", choque },
      refrescar: false,
    };
  if (error) return fallo(error, mensaje(error));
  const hecho = data?.[0];
  if (!hecho) return mal("No se pudo. Vuelve a intentarlo.");
  const [carga, cambios] = await Promise.all([
    app.rpc("carga_excel_material", { p_id: hecho.importacion_id }),
    // Qué claves cambiaron de proveedor con esta carga (1282); en un doble envío, nada nuevo.
    hecho.repetido
      ? Promise.resolve({ data: [], error: null })
      : app.rpc("cambios_proveedor_material", { p_contrato: d.contrato_id }),
  ]);
  const fila = carga.data?.[0];
  if (carga.error || !fila)
    return escrito({
      ok: false,
      error: "Se aplicó, pero no se pudo leer el resumen. Recarga la página.",
    });
  return bien({
    carga: resumenCargaDe(fila),
    repetido: hecho.repetido,
    cambios: cambios.error ? [] : (cambios.data ?? []).map((f) => cambioProveedorDe(f)),
  });
}

/** Deja el contrato (y los de otros proveedores que se tocaron) como antes de la carga. */
export async function deshacerCarga(
  cliente: ClienteSupabase,
  id: unknown,
  version: unknown,
): Promise<Salida<number>> {
  if (!esId(id) || !esVersion(version)) return mal(DATOS);
  const { data, error } = await cliente.schema("app").rpc("fn_deshacer_excel_material", {
    p_importacion: id,
    p_version: version,
  });
  if (error) return fallo(error, mensaje(error));
  return bien(data);
}

/** El acomodo de columnas que se usó la última vez con esta empresa (o null). */
export async function leerAcomodo(
  cliente: ClienteSupabase,
  empresaId: unknown,
): Promise<Salida<AcomodoGuardado | null>> {
  if (!esId(empresaId)) return mal(DATOS);
  const { data, error } = await cliente
    .schema("app")
    .rpc("acomodo_excel_material", { p_empresa: empresaId });
  if (error) return fallo(error, mensaje(error));
  return lectura({ ok: true, valor: acomodoGuardadoDe(data) });
}
