"use server";

import { refresh } from "next/cache";
import { NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import type { Json } from "@/tipos/bd";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente } from "@/lib/datos/sesion";
import { RANURAS_LOGO, type Identidad, type RanuraLogo } from "@/lib/dominio/identidad";
import { configurarIdentidad, ErrorIdentidad, quitarLogo } from "@/lib/servidor/identidad";
import type { Resultado } from "../acciones";
import { normalizarCatalogos, type CatalogosFormato } from "@/lib/dominio/formatos";

const SESION_TERMINADA = "Tu sesión de jefe terminó. Vuelve a entrar.";
/** El suplente ve la identidad pero no la cambia (1100). */
const SOLO_TITULAR_IDENTIDAD = "Solo el jefe titular cambia el logo y el membrete.";

/**
 * Identidad de la unidad (0390): renglones de la institución, unidad, delegación y ciudad. Solo el
 * jefe titular (1100: la base lo exige en app.fn_configurar_identidad); aquí se limpia el texto y
 * se da un mensaje claro. El logo se sube por /api/identidad/logo (archivo); quitarlo es esta
 * acción.
 */
export async function guardarIdentidadAccion(textos: unknown): Promise<Resultado<Identidad>> {
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: SESION_TERMINADA };
  if (!j.titular) return { ok: false, error: SOLO_TITULAR_IDENTIDAD };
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
export async function guardarCatalogosAccion(crudo: unknown): Promise<Resultado<CatalogosFormato>> {
  const cliente = await clienteServidor();
  const j = await comprobar(jefeVigente(cliente));
  if (j === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!j) return { ok: false, error: SESION_TERMINADA };
  const c = crudo === null ? null : normalizarCatalogos(crudo);
  const { data, error } = await cliente.schema("app").rpc("fn_configurar_formatos", {
    p_config: c
      ? {
          laboratorio: c.laboratorio,
          prequirurgicos: c.prequirurgicos.filter((x) => c.laboratorio.includes(x)),
          riesgos: c.riesgos,
          beneficios: c.beneficios,
        }
      : (null as unknown as Json),
  });
  if (error)
    return {
      ok: false,
      error: error.code === "42501" ? "Solo el jefe cambia los catálogos." : "No se pudo guardar.",
    };
  refresh();
  const v = normalizarCatalogos(data);
  return {
    ok: true,
    valor: {
      laboratorio: v.laboratorio,
      prequirurgicos: v.prequirurgicos,
      riesgos: v.riesgos,
      beneficios: v.beneficios,
    },
  };
}
