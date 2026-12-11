"use server";

import { clienteServidor } from "@/lib/datos/servidor";
import {
  leerPedido,
  type CargaPedido,
  type ClaveResumen,
  type EstadoOpcion,
  type PedidoGuardado,
  type SistemaDetalle,
  type SistemaResumen,
} from "@/lib/dominio/quirofano/material";
import { detalleSistemaDe, filaSistemaDe } from "@/lib/material/sistemas";
import type { Json } from "@/tipos/bd";

/**
 * El pedido de material de osteosíntesis (Q5A, 1054): el panel único de Piso y consulta externa.
 * La base toma el servicio y la unidad de la sesión (nunca del navegador) y busca cada id dentro de
 * ellos; el proveedor lo resuelve ella (nadie lo elige). Las lecturas del catálogo son las de
 * Material (1022, 1032, 1034), sin precios. Devuelven `{ ok: true, … }` o `{ ok: false, mensaje }`.
 */

export type ResultadoMaterial<T = object> =
  ({ ok: true } & T) | { ok: false; mensaje: string; conflicto?: boolean };

export type DestinoMaterial = { cirugiaId: string } | { estanciaId: string };

const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

function destino(d: DestinoMaterial): { p_cirugia: string; p_estancia: string } | null {
  const cirugia = "cirugiaId" in d ? d.cirugiaId : null;
  const estancia = "estanciaId" in d ? d.estanciaId : null;
  if (cirugia ? !esId(cirugia) : !esId(estancia)) return null;
  // La base recibe una de las dos; la otra va nula (los tipos generados las piden como texto).
  return { p_cirugia: cirugia as string, p_estancia: estancia as string };
}

function fallo(error: { code?: string; message?: string } | null): {
  ok: false;
  mensaje: string;
  conflicto?: boolean;
} {
  const m = error?.message?.trim() || NO_SE_PUDO;
  switch (error?.code) {
    case "42501":
      return { ok: false, mensaje: "Sin permiso para pedir o confirmar material." };
    case "40001":
      return {
        ok: false,
        mensaje: "Alguien cambió este pedido. Vuelve a abrirlo.",
        conflicto: true,
      };
    case "P0002":
      return { ok: false, mensaje: "Ya no está. Vuelve a cargar." };
    case "22023":
    case "P0001":
      return { ok: false, mensaje: m };
    default:
      return { ok: false, mensaje: NO_SE_PUDO };
  }
}

/** Sistemas activos del servicio (con buscador y región). */
export async function sistemasMaterialAccion(
  texto: string,
  region: string | null,
): Promise<SistemaResumen[]> {
  const t = typeof texto === "string" ? texto.slice(0, 80) : "";
  const r = typeof region === "string" && region ? region.slice(0, 40) : undefined;
  try {
    const cliente = await clienteServidor();
    const { data, error } = await cliente
      .schema("app")
      .rpc("sistemas_material", { p_texto: t || undefined, p_region: r });
    if (error || !Array.isArray(data)) return [];
    return data
      .map((f) => filaSistemaDe(f as Record<string, unknown>))
      .filter((f) => f.activo && f.id)
      .map((f) => ({
        id: f.id,
        nombre: f.nombre,
        region: f.region,
        para: f.para,
        piezas: f.piezas,
        juegos: f.juegos,
        cie9Prefijos: f.cie9Prefijos,
      }));
  } catch {
    return [];
  }
}

/** Un sistema con sus piezas y juegos. */
export async function sistemaMaterialAccion(id: string): Promise<SistemaDetalle | null> {
  if (!esId(id)) return null;
  try {
    const cliente = await clienteServidor();
    const { data, error } = await cliente.schema("app").rpc("sistema_material", { p_id: id });
    const f = Array.isArray(data) ? data[0] : null;
    if (error || !f) return null;
    const s = detalleSistemaDe(f as Record<string, unknown>);
    return {
      id: s.id,
      nombre: s.nombre,
      region: s.region,
      renglones: s.renglones.map((r) =>
        r.tipo === "pieza"
          ? {
              tipo: "pieza" as const,
              clave: r.clave,
              nombre: r.nombreCorto,
              tipoClave: r.tipoClave,
              principal: r.principal,
              opcional: r.complemento,
            }
          : {
              tipo: "juego" as const,
              juegoId: r.juegoId,
              nombre: r.nombre,
              claves: r.claves.map((c) => ({ clave: c.clave, nombre: c.nombreCorto })),
              opcional: r.complemento,
            },
      ),
    };
  } catch {
    return null;
  }
}

/** Piezas del catálogo en lenguaje del médico (pedido a medida o pieza suelta). */
export async function buscarClavesMaterialAccion(texto: string): Promise<ClaveResumen[]> {
  const t = typeof texto === "string" ? texto.trim().slice(0, 80) : "";
  if (t.length < 2) return [];
  try {
    const cliente = await clienteServidor();
    const { data, error } = await cliente
      .schema("app")
      .rpc("buscar_claves_material", { p_texto: t, p_limite: 12 });
    if (error || !Array.isArray(data)) return [];
    return data
      .filter((f) => !f.excluida && !f.oculta)
      .map((f) => ({
        clave: f.clave,
        nombre: f.nombre_corto || f.clave,
        descripcion: f.descripcion,
        tipo: f.tipo || null,
      }));
  } catch {
    return [];
  }
}

/** El pedido vivo de una cirugía o de un paciente de Piso (nulo si no hay). */
export async function leerPedidoMaterialAccion(
  d: DestinoMaterial,
): Promise<ResultadoMaterial<{ pedido: PedidoGuardado | null }>> {
  const args = destino(d);
  if (!args) return { ok: false, mensaje: "Revisa los datos." };
  try {
    const cliente = await clienteServidor();
    const { data, error } = await cliente.schema("app").rpc("pedido_material", args);
    if (error) return fallo(error);
    return { ok: true, pedido: leerPedido(data) };
  } catch {
    return fallo(null);
  }
}

/** Pide (o cambia) el material: queda «Solicitado». */
export async function pedirMaterialAccion(
  d: DestinoMaterial,
  carga: CargaPedido,
  version: number | null,
  clave: string,
): Promise<ResultadoMaterial<{ solicitudId: string; nombre: string }>> {
  const args = destino(d);
  if (!args || !esId(clave) || !Array.isArray(carga?.opciones))
    return { ok: false, mensaje: "Revisa los datos." };
  try {
    const cliente = await clienteServidor();
    const { data, error } = await cliente.schema("app").rpc("fn_pedir_material", {
      ...args,
      p_opciones: carga.opciones as unknown as Json,
      p_observaciones: carga.observaciones as string,
      p_version: version ?? undefined,
      p_clave: clave,
    });
    if (error) return fallo(error);
    const r = data as { solicitud_id: string; nombre: string };
    return { ok: true, solicitudId: r.solicitud_id, nombre: r.nombre };
  } catch {
    return fallo(null);
  }
}

/** Jefatura: confirma a mano una opción (p. ej. «sin proveedor»), la marca sin existencia o la regresa. */
export async function marcarOpcionMaterialAccion(
  opcionId: string,
  estado: EstadoOpcion,
  version: number | null,
): Promise<ResultadoMaterial> {
  if (!esId(opcionId) || !["confirmada", "sin_existencia", "pendiente"].includes(estado))
    return { ok: false, mensaje: "Revisa los datos." };
  try {
    const cliente = await clienteServidor();
    const { error } = await cliente.schema("app").rpc("fn_marcar_opcion_material", {
      p_opcion: opcionId,
      p_estado: estado,
      p_version: version as number,
    });
    if (error) return fallo(error);
    return { ok: true };
  } catch {
    return fallo(null);
  }
}
