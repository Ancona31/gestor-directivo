import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";

// Primera descarga del lector local: "Configurando el lector" con porcentaje real, "Escribir a
// mano" siempre visible, y "Reintentar" si la descarga falla. Cartillas ficticias.
const FIXTURES = "src/lib/cartilla/__fixtures__";

// Sin service worker: Playwright no intercepta (ni frena) lo que el service worker pide por su
// cuenta. La caché del lector la escribe la página igual (preparacion.ts).
test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });

/**
 * Red lenta para los archivos del lector: cada uno tarda en llegar (la primera vez que se pide),
 * así el avance por bytes se ve en varios pasos.
 */
async function frenarRed(page: Page) {
  const pedidos = new Set<string>();
  await page.route("**/ocr/**", async (ruta) => {
    const url = ruta.request().url();
    if (!url.endsWith("manifiesto.json") && !pedidos.has(url)) {
      pedidos.add(url);
      await new Promise((r) => setTimeout(r, 1800));
    }
    await ruta.continue();
  });
}

/** Lee el porcentaje cada 300 ms hasta que desaparece la pantalla de configuración. */
async function porcentajes(page: Page): Promise<number[]> {
  const vistos: number[] = [];
  const pantalla = page.locator(
    '[data-prueba="configurando-lector"], [role="status"]:has([role="progressbar"])',
  );
  await expect(pantalla.first()).toBeVisible({ timeout: 10_000 });
  for (let i = 0; i < 200; i++) {
    const barra = page.getByRole("progressbar").first();
    if (!(await barra.isVisible().catch(() => false))) break;
    // Con plazo: si la barra se quita justo aquí, sin él la lectura espera hasta agotar la prueba.
    const leido = await barra
      .getAttribute("aria-valuenow", { timeout: 1_000 })
      .catch(() => undefined);
    if (leido === undefined) continue;
    const v = Number(leido);
    if (Number.isFinite(v)) vistos.push(v);
    await page.waitForTimeout(300);
  }
  return vistos;
}

test("con la red lenta se ve el porcentaje avanzar y luego la lectura", async ({ page }) => {
  test.setTimeout(120_000);
  await frenarRed(page);
  await page.goto("/muestra/lector-cartilla");
  await page.getByLabel("Proveedor de la muestra").selectOption("local-tesseract");
  await page
    .locator('[data-prueba="entrada-cartilla"]')
    .setInputFiles(`${FIXTURES}/cartilla-p1-limpia.jpg`);
  await expect(page.getByText("Configurando el lector")).toBeVisible();
  await expect(page.getByText("Solo la primera vez · unos segundos")).toBeVisible();
  await expect(page.getByRole("button", { name: "Escribir a mano" })).toBeVisible();
  const vistos = await porcentajes(page);
  // Avanza (varios valores distintos), nunca retrocede y no muestra 100 antes de tiempo.
  expect(new Set(vistos).size).toBeGreaterThanOrEqual(3);
  for (let i = 1; i < vistos.length; i++) expect(vistos[i]).toBeGreaterThanOrEqual(vistos[i - 1]);
  await expect(page.getByText("Revisa lo que se leyó")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByLabel("NSS")).toHaveValue("9900000012-7");

  // La segunda vez el lector ya está en caché: no hay pantalla de configuración.
  await page.getByLabel("Proveedor de la muestra").selectOption("limpia");
  await page.getByLabel("Proveedor de la muestra").selectOption("local-tesseract");
  await page.reload();
  await page.getByLabel("Proveedor de la muestra").selectOption("local-tesseract");
  await page
    .locator('[data-prueba="entrada-cartilla"]')
    .setInputFiles(`${FIXTURES}/cartilla-p2-limpia.jpg`);
  await expect(page.getByText("Revisa lo que se leyó")).toBeVisible({ timeout: 60_000 });
  // (Si llegó a aparecer, fue un parpadeo: aquí solo se exige que no se quede.)
  await expect(page.getByText("Configurando el lector")).toHaveCount(0);
});

test("con la descarga bloqueada se ofrece reintentar y escribir a mano", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/ocr/**", (r) => r.abort("failed"));
  await page.goto("/muestra/lector-cartilla");
  await page.getByLabel("Proveedor de la muestra").selectOption("local-tesseract");
  await page
    .locator('[data-prueba="entrada-cartilla"]')
    .setInputFiles(`${FIXTURES}/cartilla-p1-limpia.jpg`);
  await expect(page.getByText("No se pudo descargar el lector")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Escribir a mano" })).toBeVisible();
  // Vuelve la red: reintentar descarga y lee la misma foto.
  await page.unroute("**/ocr/**");
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByText("Revisa lo que se leyó")).toBeVisible({ timeout: 90_000 });
});

test.describe("embudo de ingreso", () => {
  test.skip(!haySupabase, motivoSinSupabase);

  test("la primera descarga del lector también se ve en el embudo", async ({ page, context }) => {
    test.setTimeout(150_000);
    await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
    const s = await sembrarCensoIngreso();
    await entrarComoResidente(page, s);
    await frenarRed(page);
    await page.goto("/censo/ingresar");
    await page.getByRole("button", { name: /^Urgencias/ }).click();
    const elegir = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: /Tomar foto de la cartilla/ }).click();
    await (await elegir).setFiles(`${FIXTURES}/cartilla-p1-limpia.jpg`);
    await expect(page.getByText("Configurando el lector")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("progressbar")).toBeVisible();
    await expect(page.getByRole("button", { name: "Escribir a mano" }).last()).toBeVisible();
    await expect(page.getByText("Revisa lo que se leyó")).toBeVisible({ timeout: 120_000 });
  });
});
