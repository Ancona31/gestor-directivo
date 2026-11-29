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

  test("al desplazar a los lados solo la cama queda fija", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto("/muestra/censo");
    const region = page.getByRole("region", { name: "Pacientes del censo (datos ficticios)" });
    const fila = page.locator('tr[data-clave="p02"]');
    const cama = fila.locator('td[data-columna="cama"]');
    const nombre = fila.locator('td[data-columna="nombre"]');
    await expect(cama).toBeVisible();
    // La cama es la primera columna.
    expect(await fila.locator("td").first().getAttribute("data-columna")).toBe("cama");

    const caja = (await region.boundingBox())!;
    await region.evaluate((el) => {
      el.scrollLeft = 600;
    });
    await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(300);

    const bCama = (await cama.boundingBox())!;
    expect(Math.abs(bCama.x - caja.x)).toBeLessThanOrEqual(1);
    const bNombre = (await nombre.boundingBox())!;
    // El nombre ya pasó por debajo (o a la izquierda) de la cama.
    expect(bNombre.x + bNombre.width).toBeLessThanOrEqual(bCama.x + bCama.width + 1);
  });
});

test.describe("censo en el teléfono", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("la ficha entra empujando y se regresa con el botón", async ({ page }) => {
    await page.goto("/muestra/censo");
    await page.getByRole("button", { name: /Paciente Prueba 07/ }).click();
    const ficha = page.getByRole("region", { name: "Paciente Prueba 07" });
    await expect(ficha).toBeVisible();
    // Jerarquía visual (29-nov): la alergia va en línea, quieta (sin bloque de alerta).
    await expect(ficha.getByText("Alergia:").first()).toBeAttached();
    await ficha.getByRole("button", { name: "Censo" }).click();
    await expect(ficha).toBeHidden();
  });
});
