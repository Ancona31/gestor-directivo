import { expect, type Page } from "@playwright/test";
import { esperarHidratacion } from "./reposo";

/**
 * Los bloques del Resumen de piso como tablero (propuesta A, 16 dic): nada se pliega. «Cómo va la
 * guardia», la ocupación («piso»), «Requiere atención», «Salidas» y «Pendientes del piso» están a
 * la vista; «Mañana», «Programados», «Listos» y «Les falta» son pestañas de Quirófano. Las pruebas
 * que buscan algo DENTRO de una pestaña la eligen primero, como lo haría la persona (un toque).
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

const PESTANAS: readonly SeccionResumen[] = ["manana", "programados", "listos", "les-falta"];
export const esPestana = (clave: SeccionResumen) => PESTANAS.includes(clave);

/** El título de un bloque o, en Quirófano, su pestaña. «piso» (el mosaico) no tiene título. */
export const tituloDeSeccion = (page: Page, clave: SeccionResumen) =>
  esPestana(clave)
    ? page.locator(`[data-pestana="${clave}"]`)
    : clave === "piso"
      ? page.locator('[data-seccion="piso"]')
      : page.locator(`#titulo-${clave}`);

/** Pone a la vista un bloque (en Quirófano, elige su pestaña). */
export async function abrirSeccion(page: Page, ...claves: SeccionResumen[]) {
  for (const clave of claves) {
    if (esPestana(clave)) {
      const pestana = page.locator(`[data-pestana="${clave}"]`);
      await esperarHidratacion(pestana);
      if ((await pestana.getAttribute("aria-selected")) !== "true") await pestana.click();
      await expect(pestana).toHaveAttribute("aria-selected", "true");
    }
    await expect(page.locator(`[data-seccion="${clave}"]`)).toBeVisible();
  }
}

/** Lo que adentro de un bloque se pinta como urgente (renglón, marca o cifra en rojo). */
const ROJO_ADENTRO =
  "[data-urgente], [data-atorada], [data-guardia-no-entregada], [data-incompleta], [data-labs-vencidos], [data-aviso-labs], [data-rojo]";

/**
 * §5.4.3: todo renglón rojo de adentro pertenece a un bloque cuyo título lleva el punto rojo (y al
 * revés). En Quirófano, la pestaña lleva el punto aunque no esté elegida: nada urgente se queda
 * detrás de una pestaña sin avisar. Mira el contenido aunque la pestaña no esté elegida.
 */
export async function nadaUrgenteEscondido(page: Page) {
  const secciones = page.locator("[data-seccion]");
  // «Pendientes del piso» no sale cuando no hay ninguno.
  const conPendientes = await page.locator('[data-seccion="pendientes"]').count();
  await expect(secciones).toHaveCount(8 + conPendientes);
  for (const clave of await secciones.evaluateAll((s) =>
    s.map((x) => x.getAttribute("data-seccion")!),
  )) {
    const rojosAdentro = await page.locator(`#cuerpo-${clave}`).locator(ROJO_ADENTRO).count();
    const tituloRojo =
      (await page.locator(`[data-seccion="${clave}"]`).getAttribute("data-rojo")) === "si";
    // La ocupación se pone en rojo por la espera de cama, que adentro va en su cifra (sin marca).
    if (clave === "piso" && tituloRojo && rojosAdentro === 0) continue;
    expect({ clave, tituloRojo }, `${clave}: ${rojosAdentro} renglones rojos adentro`).toEqual({
      clave,
      tituloRojo: rojosAdentro > 0,
    });
    if (esPestana(clave as SeccionResumen)) {
      const pestana = page.locator(`[data-pestana="${clave}"]`);
      if (tituloRojo) await expect(pestana).toHaveAttribute("data-rojo", "si");
      else await expect(pestana).not.toHaveAttribute("data-rojo", /.*/);
    }
  }
}
