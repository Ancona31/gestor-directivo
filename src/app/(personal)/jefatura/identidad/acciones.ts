"use server";

import { refresh } from "next/cache";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { RANURAS_LOGO, type Identidad, type RanuraLogo } from "@/lib/dominio/identidad";
import { configurarIdentidad, ErrorIdentidad, quitarLogo } from "@/lib/servidor/identidad";
import type { Resultado } from "../acciones";

/**
 * Identidad de la unidad (0390): renglones de la institución, unidad, delegación y ciudad. Solo el
 * jefe: la base (app.es_jefe) es la barrera; aquí se limpia el texto y se da un mensaje claro.
 * El logo se sube por /api/identidad/logo (archivo); quitarlo es esta acción.
 */
export async function guardarIdentidadAccion(textos: unknown): Promise<Resultado<Identidad>> {
  const cliente = await clienteServidor();
  if (!(await jefeVigente(cliente).catch(() => null)))
    return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
  try {
    const valor = await configurarIdentidad(cliente, textos);
    refresh();
    return { ok: true, valor };
  } catch (e) {
    return { ok: false, error: e instanceof ErrorIdentidad ? e.message : "No se pudo guardar." };
  }
}

export async function quitarLogoAccion(ranura: unknown): Promise<Resultado<Identidad>> {
  if (typeof ranura !== "string" || !(RANURAS_LOGO as readonly string[]).includes(ranura))
    return { ok: false, error: "Logo desconocido." };
  const cliente = await clienteServidor();
  if (!(await jefeVigente(cliente).catch(() => null)))
    return { ok: false, error: "Tu sesión de jefe terminó. Vuelve a entrar." };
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
