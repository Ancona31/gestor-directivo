import { expect, type Page } from "@playwright/test";

/** Llenar la solicitud de consulta externa en escritorio, sin material (datos ficticios). */

export function haceDias(dias: number): string {
  return new Date(Date.now() - dias * 86_400_000).toISOString().slice(0, 10);
}

async function cie(page: Page, catalogo: "CIE-10" | "CIE-9", texto: string, codigo: string) {
  await page.getByRole("combobox", { name: new RegExp(`código ${catalogo}`) }).fill(texto);
  const opcion = page.getByRole("option").filter({ hasText: codigo }).first();
  await expect(opcion).toBeVisible();
  await opcion.click();
  const complemento = page
    .locator(`[data-buscador-cie="${catalogo === "CIE-10" ? "cie10" : "cie9"}"]`)
    .getByLabel("Complemento");
  await expect(complemento).toBeVisible();
  await complemento.fill(`${texto} de prueba`);
}

async function eleccion(page: Page, grupo: string, opcion: string) {
  const g = page.getByRole("radiogroup", { name: grupo });
  await g
    .locator("label")
    .filter({ hasText: new RegExp(`^${opcion}$`) })
    .click();
  await expect(g.getByRole("radio", { name: opcion, exact: true })).toBeChecked();
}

export async function llenarSolicitud(page: Page, nss: string, nombre: string) {
  await expect(page.locator("[data-formulario-externa]")).toBeVisible();
  await page.locator('[data-campo="nss"]').fill(nss);
  await page.locator('[data-campo="agregado"]').fill("1m1985or");
  await expect(page.locator('[data-campo="edad"]')).not.toHaveValue("");
  await page.locator('[data-campo="nombre"]').fill(nombre);
  await cie(page, "CIE-10", "fractura radio", "S52");
  await eleccion(page, "¿De qué lado?", "Derecho");
  await cie(page, "CIE-9", "reduccion abierta radio", "79.");
  await eleccion(page, "¿Requiere material de osteosíntesis?", "No");
  await eleccion(page, "¿Está incapacitado?", "No");
  await eleccion(page, "Prioridad", "Puede esperar");
  await eleccion(page, "Ruta", "Ambulatoria");
  for (const punto of ["laboratorios", "vpo", "vpa"]) {
    const fila = page.locator(`[data-punto="${punto}"]`);
    await fila.getByRole("checkbox").click();
    await fila.locator(`[data-fecha="${punto}"]`).fill(haceDias(5));
  }
}
