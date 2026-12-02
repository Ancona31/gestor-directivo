"use server";

import { refresh } from "next/cache";
import { ErrorCenso, pedirPendiente } from "@/lib/datos/censo";
import { capturaConNombre } from "@/lib/datos/censo/exigir-captura";
import { leerGuardiaEn } from "@/lib/datos/guardias";
import { ETIQUETA_PENDIENTE, type TipoPendiente } from "@/lib/dominio/censo";
import type { Resultado } from "./acciones";

/**
 * «Agregar pendiente» del médico de base (0352; entrevista del 2 dic, punto 17): lo pide a su
 * nombre («Solicitado por Dra. Cámara») y, si quiere, lo asigna a un residente. Quién pide sale de
 * la sesión; la base (app.fn_pedir_pendiente) vuelve a comprobar que sea médico de base del
 * servicio y que el residente sea activo del mismo servicio.
 */

export interface ResidenteParaPedir {
  id: string;
  nombre: string;
  grado: string | null;
  guardia: string | null;
  /** Cubre la guardia de ahora (app.guardia_en): va primero, en la lista corta. */
  deGuardia: boolean;
}

export interface PreparacionPedido {
  /** Quien abre el diálogo es médico de base: sus pendientes llevan su leyenda y se asignan. */
  medicoBase: boolean;
  /** Su nombre completo («Dra. Ana Cámara Ruiz»), para decir cómo quedará la leyenda. */
  nombre: string | null;
  residentes: ResidenteParaPedir[];
}

const NADA: PreparacionPedido = { medicoBase: false, nombre: null, residentes: [] };
const SESION_VENCIDA = "Tu sesión terminó. Vuelve a entrar para seguir.";

/**
 * Al abrir el diálogo: ¿quien mira es médico de base? Si lo es, los residentes activos de su
 * servicio (los de la guardia de ahora primero). Solo lectura, con la RLS de la sesión.
 */
export async function prepararPedidoAccion(): Promise<Resultado<PreparacionPedido>> {
  const s = await capturaConNombre();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  const yo = s.captura.personalId;
  if (!yo || s.captura.tipo === "jefe") return { ok: true, valor: NADA };
  try {
    const { data: mio } = await s.cliente
      .from("personal_lista")
      .select("tipo, nombre_completo")
      .eq("id", yo)
      .maybeSingle();
    if (mio?.tipo !== "medico_base") return { ok: true, valor: NADA };
    const [lista, guardia] = await Promise.all([
      s.cliente
        .from("personal_lista")
        .select("id, nombre_completo, grado, guardia")
        .eq("tipo", "residente"),
      leerGuardiaEn(s.cliente).catch(() => null),
    ]);
    if (lista.error) throw new Error(lista.error.message);
    const cubren = new Set((guardia?.actual.cubren ?? []).map((r) => r.id));
    const residentes = (lista.data ?? [])
      .filter((r): r is typeof r & { id: string; nombre_completo: string } =>
        Boolean(r.id && r.nombre_completo),
      )
      .map((r) => ({
        id: r.id,
        nombre: r.nombre_completo,
        grado: r.grado ?? null,
        guardia: r.guardia ?? null,
        deGuardia: cubren.has(r.id),
      }))
      .sort(
        (a, b) =>
          Number(b.deGuardia) - Number(a.deGuardia) ||
          (b.grado ?? "").localeCompare(a.grado ?? "") ||
          a.nombre.localeCompare(b.nombre, "es"),
      );
    return { ok: true, valor: { medicoBase: true, nombre: mio.nombre_completo, residentes } };
  } catch {
    return { ok: false, error: "No se pudo leer la lista de residentes. Revisa la conexión." };
  }
}

/**
 * Pide el pendiente (uno rápido por su tipo, o de texto libre) y, si se eligió, lo asigna.
 * `clave`: la del toque, para que un doble toque o un reintento no dupliquen nada.
 */
export async function pedirPendienteAccion(
  estanciaId: string,
  pedido: { tipo: TipoPendiente } | { texto: string },
  para: string | null,
  clave: string,
): Promise<Resultado<{ id: string; texto: string }>> {
  const texto = "texto" in pedido ? pedido.texto.trim() : null;
  if (texto !== null && !texto) return { ok: false, error: "Escribe el pendiente." };
  const s = await capturaConNombre();
  if (!s) return { ok: false, error: SESION_VENCIDA, sesionVencida: true };
  try {
    const r = await pedirPendiente(
      s.cliente,
      estanciaId,
      texto !== null
        ? { tipo: "otro", descripcion: texto }
        : { tipo: (pedido as { tipo: TipoPendiente }).tipo },
      { para, clave },
    );
    refresh();
    return {
      ok: true,
      valor: {
        id: r.pendienteId,
        texto: texto ?? ETIQUETA_PENDIENTE[(pedido as { tipo: TipoPendiente }).tipo],
      },
    };
  } catch (e) {
    if (e instanceof ErrorCenso) return { ok: false, error: e.message };
    return { ok: false, error: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo." };
  }
}
