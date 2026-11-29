import { expect, test, type Page } from "@playwright/test";

// Lector de cartilla en la muestra (datos ficticios; cartillas de prueba sintéticas).
const FIXTURES = "src/lib/cartilla/__fixtures__";

async function elegir(page: Page, proveedor: string) {
  await page.goto("/muestra/lector-cartilla");
  await page.getByLabel("Proveedor de la muestra").selectOption(proveedor);
}

async function subir(page: Page, archivo: string) {
  await page.locator('[data-prueba="entrada-cartilla"]').setInputFiles(`${FIXTURES}/${archivo}`);
}

test.use({ viewport: { width: 390, height: 844 } });

test("proveedor falso: foto limpia → revisar → datos confirmados", async ({ page }) => {
  await elegir(page, "limpia");
  await expect(page.getByRole("button", { name: "Tomar foto de la cartilla" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Escribir a mano" })).toBeVisible();
  await subir(page, "cartilla-p1-limpia.jpg");
  await expect(page.getByText("Revisa lo que se leyó")).toBeVisible();
  await expect(page.getByLabel("Nombre")).toHaveValue("Paciente Prueba Ficticio");
  await expect(page.getByLabel("NSS")).toHaveValue("9900000012-7");
  await expect(page.getByLabel("Agregado")).toHaveValue("1M1990OR");
  await expect(page.locator("[data-confianza=dudosa]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Escribir a mano" })).toBeVisible();
  await page.getByRole("button", { name: "Usar estos datos" }).click();
  const confirmado = page.locator('[data-prueba="confirmado"]');
  await expect(confirmado).toContainText("Paciente Prueba Ficticio");
  await expect(confirmado).toContainText("9900000012");
  await expect(confirmado).toContainText("1M1990OR");
});

test("sello sobre el nombre: se marca dudoso y no deja confirmar hasta corregirlo", async ({
  page,
}) => {
  await elegir(page, "sello_en_nombre");
  await subir(page, "cartilla-p1-sello.jpg");
  const nombre = page.locator('[data-campo="nombre"]');
  await expect(nombre).toHaveAttribute("data-confianza", "dudosa");
  await expect(nombre).toContainText("Un sello tapa el nombre.");
  await expect(page.getByLabel("Nombre")).toHaveValue("Paciente Pru?ba Fic?icio");
  await page.getByRole("button", { name: "Usar estos datos" }).click();
  await expect(page.getByText("Escribe el nombre completo.")).toBeVisible();
  await page.getByLabel("Nombre").fill("Paciente Prueba Ficticio");
  await page.getByRole("button", { name: "Usar estos datos" }).click();
  await expect(page.locator('[data-prueba="confirmado"]')).toContainText(
    "Paciente Prueba Ficticio",
  );
});

test("agregado que contradice la CURP: dudoso con el motivo", async ({ page }) => {
  await elegir(page, "agregado_contradice_curp");
  await subir(page, "cartilla-p1-limpia.jpg");
  const agregado = page.locator('[data-campo="agregado"]');
  await expect(agregado).toHaveAttribute("data-confianza", "dudosa");
  await expect(agregado).toContainText("no coincide con la CURP");
});

test("escribir a mano siempre está disponible", async ({ page }) => {
  await elegir(page, "limpia");
  await page.getByRole("button", { name: "Escribir a mano" }).click();
  await expect(page.getByText("Aquí seguiría el embudo")).toBeVisible();
});

test("lector local real: lee la cartilla de prueba en el navegador, sin salir del sitio", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const ajenas: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (
      !["127.0.0.1", "localhost"].includes(url.hostname) &&
      !url.protocol.startsWith("blob") &&
      !url.protocol.startsWith("data")
    ) {
      ajenas.push(r.url());
    }
  });
  await elegir(page, "local");
  await subir(page, "cartilla-p2-limpia.jpg");
  await expect(page.getByText("Revisa lo que se leyó")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByLabel("Nombre")).toHaveValue("Maria Elena Ejemplo Demostracion");
  await expect(page.getByLabel("NSS")).toHaveValue("9900000029-1");
  await expect(page.getByLabel("Agregado")).toHaveValue("2F1985OR");
  expect(ajenas).toEqual([]);
});
