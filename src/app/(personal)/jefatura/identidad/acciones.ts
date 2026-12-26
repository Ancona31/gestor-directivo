"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import type { Proteccion } from "@/lib/dominio/guardado-personas";
import {
  RANURAS_LOGO,
  type Identidad,
  type RanuraLogo,
  type TextosIdentidad,
} from "@/lib/dominio/identidad";
import { guardarCatalogos } from "@/lib/servidor/formatos";
import { configurarIdentidad, ErrorIdentidad, quitarLogo } from "@/lib/servidor/identidad";
import type { Resultado } from "../acciones";
import type { CatalogosFormato } from "@/lib/dominio/formatos";

const SESION_TERMINADA = "Tu sesión de jefe terminó. Vuelve a entrar.";
/** El suplente ve la identidad pero no la cambia (1100). */
const SOLO_TITULAR_IDENTIDAD = "Solo el jefe titular cambia el logo y el membrete.";

/**
 * Identidad de la unidad (0390): renglones de la institución, unidad, delegación y ciudad. Solo el
 * jefe titular (1100: la base lo exige en app.fn_configurar_identidad); aquí se limpia el texto y
 * se da un mensaje claro. El logo se sube por /api/identidad/logo (archivo); quitarlo es esta
 * acción.
 */
export async function guardarIdentidadAccion(
  textos: unknown,
  proteccion?: Proteccion<TextosIdentidad>,
): Promise<Resultado<Identidad>> {
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: SESION_TERMINADA };
  if (!j.titular) return { ok: false, error: SOLO_TITULAR_IDENTIDAD };
  try {
    const valor = await configurarIdentidad(cliente, textos, proteccion);
    refresh();
    return { ok: true, valor };
  } catch (e) {
    if (!(e instanceof ErrorIdentidad)) return { ok: false, error: "No se pudo guardar." };
    if (!e.choque) return { ok: false, error: e.message };
    refresh();
    return { ok: false, error: e.message, choque: e.choque };
  }
}

export async function quitarLogoAccion(ranura: unknown): Promise<Resultado<Identidad>> {
  if (typeof ranura !== "string" || !(RANURAS_LOGO as readonly string[]).includes(ranura))
    return { ok: false, error: "Logo desconocido." };
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: SESION_TERMINADA };
  if (!j.titular) return { ok: false, error: SOLO_TITULAR_IDENTIDAD };
  try {
    const valor = await quitarLogo(cliente, ranura as RanuraLogo);
    refresh();
    return { ok: true, valor };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof ErrorIdentidad ? e.message : "No se pudo quitar el logo.",
    };
  }
}

/**
 * Catálogos de los formatos del servicio (0391): lista corta de laboratorio, lo que abre marcado en
 * prequirúrgicos y el texto habitual de riesgos y beneficios. El jefe o su suplente (la base lo
 * exige; 1100 no lo cambia). null = de fábrica.
 */
export async function guardarCatalogosAccion(
  crudo: unknown,
  proteccion?: Proteccion<CatalogosFormato>,
): Promise<Resultado<CatalogosFormato>> {
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: SESION_TERMINADA };
  const r = await guardarCatalogos(cliente, crudo, proteccion);
  if (r.refrescar) refresh();
  return r.resultado;
}
