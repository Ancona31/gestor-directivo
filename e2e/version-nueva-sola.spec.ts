import { expect, test, type Page } from "@playwright/test";

// Versión nueva «sola, en momento seguro» (fallas de fondo del 6 dic, punto 4; decisión del jefe).
// El servidor dice otra versión (se intercepta /api/version) y la app abierta debe recargarse sola
// al volver a ella, nunca con una hoja abierta ni con texto a medio escribir, y sin bucles. Usa la
// galería /muestra (datos ficticios, sin sesión ni Supabase) con la Hoja y los campos de verdad.

const OTRA = "version-nueva-de-prueba";

/** Cuántas cargas completas lleva la página (cada recarga suma una). */
async function contarCargas(page: Page) {
  let cargas = 0;
  page.on("load", () => (cargas += 1));
  return () => cargas;
}

/** El servidor responde otra versión desde ya. */
async function servidorConOtraVersion(page: Page) {
  await page.route("**/api/version", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "cache-control": "no-store" },
      body: JSON.stringify({ version: OTRA }),
    }),
  );
}

/** Deja una marca en la página: si recarga, desaparece. */
async function marcar(page: Page) {
  await page.evaluate(() => ((window as unknown as { __marca?: boolean }).__marca = true));
}
async function sigueLaMarca(page: Page) {
  return page.evaluate(() => (window as unknown as { __marca?: boolean }).__marca === true);
}

/** «Volver a la app»: los mismos eventos que manda el navegador al regresar a primer plano. */
async function volverALaApp(page: Page) {
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
}

/** Abre la ruta y espera a que el vigía de versión haya preguntado (lo hace al montar). */
async function abrir(page: Page, ruta: string) {
  const pregunto = page.waitForResponse("**/api/version");
  await page.goto(ruta);
  await pregunto;
}

/** Vuelve a la app y espera la recarga completa (y la nueva pregunta de versión). */
async function volverYEsperarRecarga(page: Page) {
  const recargo = page.waitForEvent("load");
  const pregunto = page.waitForResponse("**/api/version");
  await volverALaApp(page);
  await recargo;
  await pregunto;
}

test.describe("versión nueva: recarga sola en momento seguro", () => {
  test("sin nada abierto, al volver a la app se recarga sola y conserva la ruta", async ({
    page,
  }) => {
    await servidorConOtraVersion(page);
    await abrir(page, "/muestra#capas");
    await marcar(page);
    await volverYEsperarRecarga(page);
    expect(await sigueLaMarca(page)).toBe(false);
    await expect(page).toHaveURL(/\/muestra#capas$/);
    // Sin diálogo ni aviso obligatorio: la recarga del sondeo es silenciosa.
    await expect(page.locator("[data-version-nueva]")).toHaveCount(0);
  });

  test("con una hoja abierta y texto escrito NO recarga; al cerrarla, sí", async ({ page }) => {
    await servidorConOtraVersion(page);
    await abrir(page, "/muestra");
    await page.getByRole("button", { name: "Hoja con detentes" }).click();
    const hoja = page.getByRole("dialog", { name: "Nota de prueba" });
    await expect(hoja).toBeVisible();
    await hoja.getByRole("textbox").first().fill("Texto ficticio a medio escribir");
    await marcar(page);

    await volverALaApp(page);
    // Le da tiempo de sobra (el vigía revisa cada segundo mientras espera).
    await page.waitForTimeout(3_000);
    await volverALaApp(page);
    await page.waitForTimeout(1_500);
    expect(await sigueLaMarca(page)).toBe(true);
    await expect(hoja.getByRole("textbox").first()).toHaveValue("Texto ficticio a medio escribir");

    // Al cerrarla (terminar lo que hacía) es momento seguro: se recarga sola.
    const recargo = page.waitForEvent("load");
    await hoja.getByRole("button", { name: "Listo" }).click();
    await recargo;
    expect(await sigueLaMarca(page)).toBe(false);
    await expect(page).toHaveURL(/\/muestra$/);
  });

  test("con texto a medio escribir fuera de una hoja NO recarga; al borrarlo, sí", async ({
    page,
  }) => {
    await servidorConOtraVersion(page);
    await abrir(page, "/muestra/ajustes");
    const nombre = page.getByRole("textbox", { name: "Nombre" });
    await nombre.fill("Servicio ficticio en edición");
    await marcar(page);
    await volverALaApp(page);
    await page.waitForTimeout(2_500);
    expect(await sigueLaMarca(page)).toBe(true);

    await nombre.fill("");
    await volverYEsperarRecarga(page);
    expect(await sigueLaMarca(page)).toBe(false);
    await expect(page).toHaveURL(/\/muestra\/ajustes$/);
  });

  test("con las hojas de papel en la página NO recarga; al quitarse, sí", async ({ page }) => {
    // En el iPad el diálogo de impresión sigue abierto sobre ellas, sin que la página lo sepa.
    await servidorConOtraVersion(page);
    await abrir(page, "/muestra");
    await page.evaluate(() => {
      const papel = document.createElement("div");
      papel.setAttribute("data-impresion-argus", "");
      papel.hidden = true;
      document.body.append(papel);
    });
    await marcar(page);
    await volverALaApp(page);
    await page.waitForTimeout(3_000);
    expect(await sigueLaMarca(page)).toBe(true);

    const recargo = page.waitForEvent("load");
    await page.evaluate(() => document.querySelector("div[data-impresion-argus]")?.remove());
    await recargo;
    expect(await sigueLaMarca(page)).toBe(false);
  });

  test("sin bucle: si tras recargar el servidor sigue con otra versión, no recarga en cadena", async ({
    page,
  }) => {
    const cargas = await contarCargas(page);
    await servidorConOtraVersion(page);
    await abrir(page, "/muestra");
    await volverYEsperarRecarga(page);
    expect(cargas()).toBe(2);

    // La versión del cliente sigue siendo otra: por más que se vuelva a la app, no recarga sola
    // otra vez hacia la misma versión.
    await marcar(page);
    for (let i = 0; i < 3; i += 1) {
      await volverALaApp(page);
      await page.waitForTimeout(1_200);
    }
    expect(await sigueLaMarca(page)).toBe(true);
    expect(cargas()).toBe(2);
    await expect(page.locator("[data-version-nueva]")).toHaveCount(0);
  });

  test("la versión del servidor se pregunta sin caché y sin datos", async ({ request }) => {
    const r = await request.get("/api/version");
    expect(r.ok()).toBe(true);
    expect(r.headers()["cache-control"]).toContain("no-store");
    const cuerpo = (await r.json()) as Record<string, unknown>;
    expect(Object.keys(cuerpo)).toEqual(["version"]);
    expect(typeof cuerpo.version).toBe("string");
  });
});
