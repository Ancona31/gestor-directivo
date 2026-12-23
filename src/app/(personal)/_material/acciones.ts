"use server";

import { refresh } from "next/cache";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { capturaConNombre } from "@/lib/datos/censo/exigir-captura";
import { SIN_SESION, type Resultado, type Salida } from "@/lib/datos/material/comun";
import * as pedido from "@/lib/datos/material/pedido";
import type { DestinoMaterial } from "@/lib/datos/material/pedido";
import { guardarComoSistema as guardarSistemaNuevo } from "@/lib/datos/material/sistemas";
import * as usado from "@/lib/datos/material/usado";
import type { CargaPedido, EstadoOpcion } from "@/lib/material/pedido";
import type { CargaUsado } from "@/lib/material/usado";
import { conJefe } from "../configuracion/material/_comun/conJefe";

/**
 * Acciones de los componentes de Material (`src/componentes/material`). Solo comprueban la sesión de
 * quien captura (o de la jefatura) y llaman al caso de uso; la base decide servicio, unidad y permiso.
 */
async function conCaptura<T>(
  caso: (cliente: ClienteSupabase) => Promise<Salida<T>>,
): Promise<Resultado<T>> {
  const s = await capturaConNombre();
  if (!s) return { ok: false, error: SIN_SESION.replace("de jefe ", "") };
  const r = await caso(s.cliente);
  if (r.refrescar) refresh();
  return r.resultado;
}

// ── Pedir ────────────────────────────────────────────────────────────────────────────────────────
export async function leerPedido(destino: DestinoMaterial) {
  return conCaptura((c) => pedido.leerPedido(c, destino));
}
export async function pedirMaterial(
  destino: DestinoMaterial,
  carga: CargaPedido,
  version: number | null,
  clave: string,
) {
  return conCaptura((c) => pedido.pedirMaterial(c, destino, carga, version, clave));
}
/** El vale salió a imprimir. No refresca: la hoja del vale sigue abierta. */
export async function marcarValeImpreso(destino: DestinoMaterial) {
  return conCaptura((c) => pedido.marcarValeImpreso(c, destino));
}
/** «No requiere», mientras no haya pedido (la respuesta de Piso, 0968, y su pendiente). */
export async function noRequiereMaterial(estanciaId: string) {
  return conCaptura((c) => pedido.noRequiere(c, estanciaId));
}
/** El pedido que se armó en el formulario de urgencia, ya registrada su cirugía. */
export async function completarPedido(cirugiaId: string, carga: CargaPedido, clave: string) {
  return conCaptura((c) => pedido.completarPedido(c, cirugiaId, carga, clave));
}
/** El pedido que se armó en la solicitud de consulta externa, ya creada su cirugía. */
export async function pedirMaterialDeSolicitud(
  solicitudId: string,
  carga: CargaPedido,
  clave: string,
) {
  return conCaptura((c) => pedido.pedirMaterialDeSolicitud(c, solicitudId, carga, clave));
}
export async function sistemasParaPedir() {
  return conCaptura((c) => pedido.sistemasParaPedir(c));
}
export async function buscarSistemasParaPedir(texto: string) {
  return conCaptura((c) => pedido.buscarSistemasParaPedir(c, texto));
}
export async function sistemaParaPedir(id: string) {
  return conCaptura((c) => pedido.sistemaParaPedir(c, id));
}
export async function buscarPiezas(texto: string) {
  return conCaptura((c) => pedido.buscarPiezas(c, texto));
}

// ── Solo jefatura ────────────────────────────────────────────────────────────────────────────────
export async function marcarOpcion(opcionId: string, estado: EstadoOpcion, version: number | null) {
  return conJefe((c) => pedido.marcarOpcion(c, opcionId, estado, version));
}
export async function leerQuienTrae(dia: string | null) {
  return conJefe((c) => pedido.leerQuienTrae(c, dia));
}
export async function guardarComoSistema(nuevo: Parameters<typeof guardarSistemaNuevo>[1]) {
  return conJefe((c) => guardarSistemaNuevo(c, nuevo));
}

// ── Material usado ───────────────────────────────────────────────────────────────────────────────
export async function leerMaterialUsado(cirugiaId: string) {
  return conCaptura((c) => usado.leerMaterialUsado(c, cirugiaId));
}
export async function guardarMaterialUsado(
  cirugiaId: string,
  carga: CargaUsado,
  version: number | null,
  clave: string,
) {
  return conCaptura(async (c) => ({
    ...(await usado.guardarMaterialUsado(c, cirugiaId, carga, version, clave)),
    // Sin refrescar la página: recién cerrada la cirugía se perdería lo que sigue en pantalla (las fotos
    // del resultado). Quien lo usa lee de nuevo lo suyo.
    refrescar: false,
  }));
}
export async function buscarPiezasUsadas(texto: string) {
  return conCaptura((c) => usado.buscarPiezasUsadas(c, texto));
}
