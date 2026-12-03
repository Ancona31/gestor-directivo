import { expect, type Page } from "@playwright/test";
import { esperarHidratacion } from "./reposo";

/**
 * Secciones plegadas del Resumen de piso (S1): de fábrica solo «El piso ahora» viene abierta. Las
 * pruebas que buscan algo DENTRO de otra sección la abren primero, como lo haría la persona (un
 * toque al título). Si ya está abierta, no la toca.
 */
export type SeccionResumen =
  | "piso"
  | "atencion"
  | "listos"
  | "les-falta"
  | "manana"
  | "programados"
  | "salidas"
  | "pendientes"
  | "guardia";

export const tituloDeSeccion = (page: Page, clave: SeccionResumen) =>
  page.locator(`[data-seccion="${clave}"] > h2 > button`);

export async function abrirSeccion(page: Page, ...claves: SeccionResumen[]) {
  for (const clave of claves) {
    const boton = tituloDeSeccion(page, clave);
    await esperarHidratacion(boton);
    if ((await boton.getAttribute("aria-expanded")) !== "true") await boton.click();
    await expect(boton).toHaveAttribute("aria-expanded", "true");
  }
}

/** Lo que adentro de una sección se pinta como urgente (renglón, marca o cifra en rojo). */
const ROJO_ADENTRO =
  "[data-urgente], [data-atorada], [data-guardia-no-entregada], [data-incompleta], [data-labs-vencidos], [data-aviso-labs], [data-rojo]";

/**
 * §5.4.3: todo renglón rojo de adentro pertenece a una sección cuyo título está en rojo (y al
 * revés: un título en rojo tiene algo rojo adentro). Mira el contenido aunque esté plegado.
 */
export async function nadaUrgenteEscondido(page: Page) {
  const secciones = page.locator("[data-seccion]");
  await expect(secciones).toHaveCount(9);
  for (const clave of await secciones.evaluateAll((s) =>
    s.map((x) => x.getAttribute("data-seccion")!),
  )) {
    const rojosAdentro = await page.locator(`#cuerpo-${clave}`).locator(ROJO_ADENTRO).count();
    const tituloRojo =
      (await page.locator(`[data-seccion="${clave}"]`).getAttribute("data-rojo")) === "si";
    // «El piso ahora» se pone en rojo por la espera de cama, que adentro va en su cifra (sin marca).
    if (clave === "piso" && tituloRojo && rojosAdentro === 0) continue;
    expect({ clave, tituloRojo }, `${clave}: ${rojosAdentro} renglones rojos adentro`).toEqual({
      clave,
      tituloRojo: rojosAdentro > 0,
    });
  }
}
