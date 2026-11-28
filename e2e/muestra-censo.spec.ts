import { expect, test } from "@playwright/test";

// Censo de muestra (datos ficticios): densidad de escritorio, copiado y ficha empujada en el teléfono.

test.describe("censo de escritorio", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("caben al menos 18 pacientes sin desplazar", async ({ page }) => {
    await page.goto("/muestra/censo");
    const filas = page.locator("tr[data-clave]");
    await expect(filas.first()).toBeVisible();
    const visibles = await filas.evaluateAll(
      (trs) => trs.filter((tr) => tr.getBoundingClientRect().bottom <= window.innerHeight).length,
    );
    expect(visibles).toBeGreaterThanOrEqual(18);
  });

  test("la selección se copia separada por tabuladores y la fila abre el inspector", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/muestra/censo");
    await page.locator('tr[data-clave="p02"] input[type=checkbox]').click();
    await page.locator('tr[data-clave="p04"] input[type=checkbox]').click({ modifiers: ["Shift"] });
    await page.locator('tr[data-clave="p03"]').focus();
    await page.keyboard.press("ControlOrMeta+c");
    await expect(page.getByText("Copiadas 3 filas")).toBeVisible();
    const copiado = await page.evaluate(() => navigator.clipboard.readText());
    const lineas = copiado.split("\n");
    expect(lineas).toHaveLength(4);
    expect(lineas[0].split("\t")[0]).toBe("Nombre");
    expect(lineas[1].split("\t")).toEqual(expect.arrayContaining(["Paciente Prueba 02"]));

    await page.locator('tr[data-clave="p07"] td').nth(5).click();
    await expect(page.getByRole("complementary", { name: "Paciente Prueba 07" })).toBeVisible();
  });
});

test.describe("censo en el teléfono", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("la ficha entra empujando y se regresa con el botón", async ({ page }) => {
    await page.goto("/muestra/censo");
    await page.getByRole("button", { name: /Paciente Prueba 07/ }).click();
    const ficha = page.getByRole("region", { name: "Paciente Prueba 07" });
    await expect(ficha).toBeVisible();
    await expect(ficha.getByRole("alert").first()).toContainText("Alergia");
    await ficha.getByRole("button", { name: "Censo" }).click();
    await expect(ficha).toBeHidden();
  });
});
