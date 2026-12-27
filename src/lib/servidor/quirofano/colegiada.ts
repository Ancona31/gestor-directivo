"use server";

import { headers } from "next/headers";
import { clienteServidor } from "@/lib/datos/servidor";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { origenPublico } from "@/lib/servidor/origen";
import type { EnlaceDia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { trasCerrarColegiada } from "./envio-enlace";
import * as casos from "@/lib/datos/quirofano/colegiada-operaciones";
import { leerPanelPersonas } from "@/lib/datos/quirofano/colegiada-directorio";
import { cerrarJunta as cerrarJuntaMesa } from "@/lib/datos/quirofano/mesa/operaciones";
import type { CambiosJunta, Resultado } from "@/lib/datos/quirofano/colegiada-operaciones";
import type { EstadoColegiada } from "@/lib/dominio/quirofano/ciclo";
import type { VistoYClave } from "@/lib/datos/quirofano/colegiada-enlace";
import type { JuntaVista } from "@/lib/dominio/quirofano/choque-junta";

/**
 * Acciones del ciclo de la colegiada (Q4A, 0982). Solo el moderador (el jefe dueño de la
 * plataforma de fábrica y los moderadores nombrados): lo comprueba la base, que toma la unidad de
 * la sesión (nunca del navegador). Los ids que llegan (junta, ciclo) se buscan dentro de esa
 * unidad: uno ajeno es «no existe».
 *
 * Cada una devuelve `{ ok: true, … }` o `{ ok: false, error, codigo }` con el mensaje en llano (los
 * de la base ya lo son). No refrescan la pantalla: la pantalla vuelve a leer el estado (y el canal
 * `quirofano:<unidad>` avisa a las demás).
 *
 * Aquí solo se obtiene el cliente de la sesión: validación, llamada a la base y mensajes viven en
 * `src/lib/datos/quirofano/colegiada-operaciones.ts`. El enlace tras el cierre (clave de servicio)
 * se queda aquí.
 */

export type {
  CambiosJunta,
  CodigoError,
  Resultado,
} from "@/lib/datos/quirofano/colegiada-operaciones";

export async function leerEstadoColegiadaAccion(): Promise<EstadoColegiada | null> {
  return leerEstadoColegiada(await clienteServidor());
}

/** Agrega (`id` nulo) o cambia una junta. */
export async function guardarJuntaAccion(
  id: string | null,
  cambios: CambiosJunta,
  versionActual?: number | null,
  x: VistoYClave<Partial<JuntaVista>> = {},
): Promise<Resultado<{ id: string }>> {
  return casos.guardarJunta(await clienteServidor(), id, cambios, versionActual, x);
}

export async function quitarJuntaAccion(
  id: string,
  versionActual?: number | null,
  x: VistoYClave<{ junta: JuntaVista }> = {},
): Promise<Resultado> {
  return casos.quitarJunta(await clienteServidor(), id, versionActual, x);
}

export async function pausarColegiadaAccion(
  pausar: boolean,
): Promise<Resultado<{ pausada: boolean }>> {
  return casos.pausarColegiada(await clienteServidor(), pausar);
}

/** «Abrir la carga antes»: la semana que se ve. */
export async function abrirCicloAccion(
  proximo?: { juntaId: string; semana: string } | null,
): Promise<Resultado> {
  return casos.abrirCiclo(await clienteServidor(), {
    juntaId: proximo?.juntaId,
    semana: proximo?.semana,
  });
}

export async function iniciarJuntaAccion(
  cicloId: string,
  versionActual?: number | null,
): Promise<Resultado> {
  return casos.iniciarJunta(await clienteServidor(), cicloId, versionActual);
}

/** «Adelantar» o «retrasar»: la junta a ese instante (ISO; lo arma la pantalla en la zona de la unidad). */
export async function moverJuntaAccion(
  cicloId: string,
  juntaEn: string,
  versionActual?: number | null,
  x: VistoYClave<{ junta_en: string }> = {},
): Promise<Resultado> {
  return casos.moverJunta(await clienteServidor(), cicloId, juntaEn, versionActual, x);
}

export async function cerrarColegiadaAccion(
  cicloId: string,
  versionActual?: number | null,
): Promise<Resultado<{ autorizadas: number; enlace: EnlaceDia | null }>> {
  const cliente = await clienteServidor();
  const r = await casos.cerrarColegiada(cliente, cicloId, versionActual);
  if (!r.ok) return r;
  // E4C: el acta ya nació en la base (al cerrar); aquí el enlace público (envio-enlace.ts). Nunca tumba
  // el cierre.
  const enlace = await trasCerrarColegiada(cliente, origenPublico(await headers()));
  return { ok: true, autorizadas: r.autorizadas, enlace };
}

/* ── Mesa de la colegiada: lo que necesita la dirección pública de la app ──────────────────────── */

/**
 * Cerrar la junta desde la mesa (paso 5): lo apartado y propuesto queda confirmado y se congela el
 * acta; como el cierre del ciclo, deja listo el enlace público (si el
 * moderador no lo apagó). El enlace nunca tumba el cierre.
 */
export async function cerrarJuntaMesaAccion(d: Parameters<typeof cerrarJuntaMesa>[1]) {
  const cliente = await clienteServidor();
  const r = await cerrarJuntaMesa(cliente, d);
  if (r.ok) await trasCerrarColegiada(cliente, origenPublico(await headers()));
  return r;
}

/**
 * El directorio de la colegiada y los datos de la hoja de códigos de Acceso (hospital y su dirección
 * fija) para la junta: «Agregar del directorio», «Agregar persona nueva» (su QR abre en el teléfono
 * de la persona con la dirección pública) y la persona de un compromiso. Solo el moderador.
 */
export async function leerDirectorioJuntaAccion() {
  const origen = origenPublico(await headers());
  return leerPanelPersonas(await clienteServidor(), origen).catch(() => null);
}
