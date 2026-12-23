import { expect, type Page } from "@playwright/test";

/** Elegir el material desde Piso en las E2E: su panel, guardar y lo que se ofrece después. */

export const panelDeMaterial = (page: Page) =>
  page.locator("dialog[open]").filter({ has: page.locator("[data-panel-material]") });

/**
 * Lo que queda a la vista ya guardado. Con el modo «guardar» de Material, el mismo panel con «Imprimir
 * solicitud» y «Listo»; mientras ese modo no llegue, el vale que se abre solo.
 */
const imprimirSolicitud = (page: Page) =>
  page
    .getByRole("button", { name: "Imprimir solicitud", exact: true })
    .or(page.getByRole("dialog", { name: "Vale de material" }));

/** Guarda lo que haya en el panel. Lo que sigue (imprimir, opcional) queda a la vista. */
export async function guardarMaterial(page: Page) {
  await panelDeMaterial(page)
    .getByRole("button", {
      name: /^(Guardar material|Pedir e imprimir vale|Guardar e imprimir vale)$/,
    })
    .click();
  await expect(imprimirSolicitud(page)).toBeVisible({ timeout: 20_000 });
}

/** Termina sin imprimir. */
export async function terminarSinImprimir(page: Page) {
  // La base ya cerró el pendiente y la lista se volvió a leer: lo de imprimir no se fue con él.
  await expect(imprimirSolicitud(page)).toBeVisible();
  const listo = page.getByRole("button", { name: "Listo", exact: true });
  const vale = page.getByRole("dialog", { name: "Vale de material" });
  await listo
    .or(vale.getByRole("button", { name: "Cerrar" }))
    .first()
    .click();
  await expect(imprimirSolicitud(page)).toHaveCount(0);
}

/** En el panel abierto: busca el sistema, lo toca, guarda y termina sin imprimir. */
export async function elegirYGuardar(page: Page, sistema: string) {
  const panel = panelDeMaterial(page);
  const buscar = panel.getByLabel("Buscar sistema");
  await expect(buscar).toBeVisible({ timeout: 20_000 });
  await expect(async () => {
    await buscar.fill(sistema);
    await panel.locator(`[data-sistema="${sistema}"]`).first().click({ timeout: 3_000 });
    await expect(panel.locator("[data-editor-opcion]")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await guardarMaterial(page);
  await terminarSinImprimir(page);
}
