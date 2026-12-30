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
  // Lo escrito ya está puesto, con mayúscula inicial
  // (con los acentos del nombre del código).
  await expect
    .poll(async () =>
      (await complemento.inputValue()).normalize("NFD").replace(/\p{Diacritic}/gu, ""),
    )
    .toBe(texto[0]!.toUpperCase() + texto.slice(1));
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
  await page.locator('[data-campo="telefono"]').fill("9990000001");
  await cie(page, "CIE-10", "fractura radio", "S52");
  await cie(page, "CIE-9", "reduccion abierta radio", "79.");
  // Ya no se pregunta el lado (Ángel, 26-dic): se avisa bajo la operación y lo pone un toque.
  await expect(page.getByText("¿De qué lado?")).toHaveCount(0);
  await page.locator('[data-buscador-cie="cie9"] [data-poner-lado="derecho"]').click();
  await eleccion(page, "¿Requiere material de osteosíntesis?", "No");
  await eleccion(page, "¿Está incapacitado?", "No");
  await eleccion(page, "Prioridad", "Puede esperar");
  await eleccion(page, "Ruta", "Ambulatoria");
  for (const punto of ["laboratorios", "vpo", "vpa"]) {
    const fila = page.locator(`[data-punto="${punto}"]`);
    await fila.locator(`[data-fecha="${punto}"]`).fill(haceDias(5));
  }
}
