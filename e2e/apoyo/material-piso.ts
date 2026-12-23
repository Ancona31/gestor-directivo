import { expect, type Page } from "@playwright/test";
import { cerrarGuardado } from "./material";

/** Elegir el material desde Piso en las E2E: su panel, guardar y lo que se ofrece después. */

export const panelDeMaterial = (page: Page) =>
  page.locator("dialog[open]").filter({ has: page.locator("[data-panel-material]") });

/** Guarda lo que haya en el panel. Queda a la vista «Imprimir solicitud» (opcional) y «Listo». */
export async function guardarMaterial(page: Page) {
  await panelDeMaterial(page)
    .getByRole("button", { name: "Guardar material", exact: true })
    .click();
  // En su hoja: la tarjeta del paciente, ya releída detrás, también tiene un «Imprimir solicitud».
  await expect(
    page
      .getByRole("dialog", { name: "Material guardado" })
      .getByRole("button", { name: "Imprimir solicitud" }),
  ).toBeVisible({ timeout: 20_000 });
}

/**
 * Termina sin imprimir. La base ya cerró el pendiente y la lista se volvió a leer: «Imprimir
 * solicitud» sigue ahí, no se fue con él.
 */
export const terminarSinImprimir = cerrarGuardado;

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
