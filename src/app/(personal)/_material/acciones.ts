"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { capturaConNombre } from "@/lib/datos/censo/exigir-captura";
import { SIN_SESION, type Resultado, type Salida } from "@/lib/datos/material/comun";
import * as pedido from "@/lib/datos/material/pedido";
import type { DestinoMaterial, MaterialPedido, RequiereVisto } from "@/lib/datos/material/pedido";
import { guardarComoSistema as guardarSistemaNuevo } from "@/lib/datos/material/sistemas";
import * as usado from "@/lib/datos/material/usado";
import type { Visto } from "@/lib/dominio/guardado";
import type { CargaPedido, EstadoOpcion, MarcasVistas, PedidoVisto } from "@/lib/material/pedido";
import type { CargaUsado, MaterialUsadoVista, UsadoVisto } from "@/lib/material/usado";
import { conJefe } from "../configuracion/material/_comun/conJefe";

/**
 * Acciones de los componentes de Material (`src/componentes/material`). Solo comprueban la sesión de
 * quien captura (o de la jefatura) y llaman al caso de uso; la base decide servicio, unidad y permiso.
 *
 * Ninguna refresca la pantalla cuando sale bien: la confirmación vuelve en cuanto escribe la base, y
 * quien la usa relee lo suyo (el pedido, y una sola vez su pantalla: `useReleerPantalla`, o lo que le
 * diga `alCambiar`). Solo se refresca si alguien lo cambió antes: lo que se ve ya no es lo vigente.
 */
const soloSiFalla = <T>(r: Salida<T>): Salida<T> =>
  r.resultado.ok ? { ...r, refrescar: false } : r;

async function conCaptura<T>(
  caso: (cliente: ClienteSupabase) => Promise<Salida<T>>,
): Promise<Resultado<T>> {
  const s = await capturaConNombre();
  if (s === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!s) return { ok: false, error: SIN_SESION.replace("de jefe ", "") };
  const r = soloSiFalla(await caso(s.cliente));
  if (r.refrescar) refresh();
  return r.resultado;
}

/** Solo relee la pantalla que se ve, con la sesión de quien la ve (ver `useReleerPantalla`). */
export async function releerPantalla() {
  refresh();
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
  visto?: Visto<PedidoVisto>,
): Promise<Resultado<MaterialPedido>> {
  return conCaptura((c) => pedido.pedirMaterial(c, destino, carga, version, clave, visto));
}
/** El vale salió a imprimir. `clave`: el id de esta impresión. */
export async function marcarValeImpreso(
  destino: DestinoMaterial,
  clave?: string,
  enElPapel?: string | null,
) {
  return conCaptura((c) => pedido.marcarValeImpreso(c, destino, clave, enElPapel));
}
/** ¿Cambió a nombre de quién sale el vale que se está viendo? */
export async function valeConOtraPersona(destino: DestinoMaterial, enElPapel: string | null) {
  return conCaptura((c) => pedido.valeConOtraPersona(c, destino, enElPapel));
}
/** «No se imprimió» y «Dejar sin imprimir»: quita solo esa impresión. */
export async function quitarValeImpreso(clave: string) {
  return conCaptura((c) => pedido.quitarValeImpreso(c, clave));
}
/** «No requiere», mientras no haya pedido (la respuesta de Piso, 0968, y su pendiente). */
export async function noRequiereMaterial(
  estanciaId: string,
  visto: Visto<RequiereVisto>,
  clave: string,
): Promise<Resultado> {
  return conCaptura((c) => pedido.noRequiere(c, estanciaId, visto, clave));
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
/** Todo lo del panel en un viaje: Next manda las acciones una tras otra. */
export async function leerParaElPanel(que: Parameters<typeof pedido.leerParaElPanel>[1]) {
  return conCaptura((c) => pedido.leerParaElPanel(c, que));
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
export async function marcarOpcion(
  opcionId: string,
  estado: EstadoOpcion,
  version: number | null,
  visto?: Visto<MarcasVistas>,
  clave?: string,
): Promise<Resultado> {
  return conJefe(async (c) =>
    soloSiFalla(await pedido.marcarOpcion(c, opcionId, estado, version, visto, clave)),
  );
}
export async function guardarComoSistema(nuevo: Parameters<typeof guardarSistemaNuevo>[1]) {
  return conJefe(async (c) => soloSiFalla(await guardarSistemaNuevo(c, nuevo)));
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
  visto?: Visto<UsadoVisto>,
): Promise<Resultado<MaterialUsadoVista>> {
  return conCaptura(async (c) => ({
    ...(await usado.guardarMaterialUsado(c, cirugiaId, carga, version, clave, visto)),
    // Sin refrescar la página: recién cerrada la cirugía se perdería lo que sigue en pantalla (las fotos
    // del resultado). Quien lo usa lee de nuevo lo suyo.
    refrescar: false,
  }));
}
export async function buscarPiezasUsadas(texto: string) {
  return conCaptura((c) => usado.buscarPiezasUsadas(c, texto));
}
