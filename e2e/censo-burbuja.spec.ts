import { devices, expect, test, type Page } from "@playwright/test";
import { prepararRecienIngresado, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { crearEnlacePersona, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";

// Burbuja de los íconos del censo (entrevista del 2 dic, punto 32): con el diseño de Argus, a medio
// segundo de dejar el cursor; clic o toque en el ícono la deja fija hasta tocar fuera o Esc, y ese
// clic NO abre el cambio de estado ni la ficha. Texto limpio: «Le falta» y la lista. Datos
// ficticios; sin depender de la hora.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 90_000 });

async function entrar(page: Page) {
  const s = await sembrarCensoIngreso();
  await prepararRecienIngresado(s);
  await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
  await page.goto("/censo");
  await expect(page.getByRole("heading", { level: 1, name: "Censo" }).first()).toBeVisible();
  return s;
}

test.use({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });

test.describe("escritorio 1280", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("medio segundo con el cursor; clic la fija sin abrir «Cambiar estado»; fuera o Esc la cierran", async ({
    page,
  }) => {
    await entrar(page);
    const icono = page.locator("table [data-semaforo='amarillo']").first();
    await esperarHidratacion(icono);
    const id = await icono.getAttribute("aria-describedby");
    expect(id).toBeTruthy();
    const burbuja = page.locator(`[id="${id}"]`);
    await expect(burbuja).toHaveAttribute("role", "tooltip");
    await expect(burbuja).toBeHidden();
    // Sin el «title» del navegador.
    await expect(icono.locator("[title]")).toHaveCount(0);
    await expect(icono).not.toHaveAttribute("title");

    // Cursor encima: no aparece al instante; sí al medio segundo.
    const caja = (await icono.boundingBox())!;
    await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
    await page.waitForTimeout(250);
    await expect(burbuja).toBeHidden();
    await expect(burbuja).toBeVisible({ timeout: 1500 });
    await expect(burbuja).toHaveAttribute("data-estado", "flotante");
    // Texto limpio: «Le falta» y la lista sin repetir «Falta».
    await expect(burbuja).toContainText("Le falta");
    await expect(burbuja).toContainText("hemoglobina");
    await expect(burbuja).not.toContainText("Falta hemoglobina");
    await expect(burbuja).not.toContainText("Le falta algo");
    // No tapa la fila: queda debajo (o encima) de ella.
    const fila = (await icono.locator("xpath=ancestor::tr").boundingBox())!;
    const b = (await burbuja.boundingBox())!;
    expect(b.y >= fila.y + fila.height - 1 || b.y + b.height <= fila.y + 1).toBe(true);
    // Al salir el cursor, se va.
    await page.mouse.move(5, 5);
    await expect(burbuja).toBeHidden();

    // Clic: fija, sin esperar, y sin navegar al cambio de estado.
    const url = page.url();
    await icono.click();
    await expect(burbuja).toBeVisible();
    await expect(burbuja).toHaveAttribute("data-estado", "fija");
    await page.mouse.move(5, 400);
    await page.waitForTimeout(700);
    await expect(burbuja).toBeVisible();
    expect(page.url()).toBe(url);
    await expect(page.getByRole("dialog", { name: /Cambiar estado/ })).toHaveCount(0);
    // Tocar fuera la cierra.
    await page.mouse.click(640, 120);
    await expect(burbuja).toBeHidden();
    // Esc también.
    await icono.click();
    await expect(burbuja).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(burbuja).toBeHidden();

    // El chip de estado sí abre «Cambiar estado».
    await page.locator("[data-cambiar-estado]:visible").first().click();
    await expect(page).toHaveURL(/\/estado$/);
  });

  test("el foco del teclado la abre y al irse se cierra", async ({ page }) => {
    await entrar(page);
    const icono = page.locator("table [data-semaforo='amarillo']").first();
    await esperarHidratacion(icono);
    const burbuja = page.locator(`[id="${await icono.getAttribute("aria-describedby")}"]`);
    await icono.focus();
    // Foco programático no es «visible»: con el teclado sí.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(icono).toBeFocused();
    await expect(burbuja).toBeVisible();
    await expect(icono).toHaveAccessibleDescription(/Le falta.*hemoglobina/);
    await page.keyboard.press("Tab");
    await expect(burbuja).toBeHidden();
  });

  test("al desplazar no se queda huérfana: sigue al ícono o se cierra si sale de la vista", async ({
    page,
  }) => {
    await entrar(page);
    const icono = page.locator("table [data-semaforo='amarillo']").first();
    await esperarHidratacion(icono);
    const burbuja = page.locator(`[id="${await icono.getAttribute("aria-describedby")}"]`);
    await icono.click();
    await expect(burbuja).toBeVisible();
    await page.evaluate(() => window.scrollBy(0, 4000));
    await page.mouse.wheel(0, 4000);
    await expect
      .poll(async () => {
        if (!(await burbuja.isVisible())) return "cerrada";
        const a = (await icono.boundingBox())!;
        const b = (await burbuja.boundingBox())!;
        return Math.abs(b.y - (a.y + a.height)) < 120 || Math.abs(a.y - (b.y + b.height)) < 120
          ? "junto al ícono"
          : "huérfana";
      })
      .not.toBe("huérfana");
  });
});

test.describe("teléfono 390", () => {
  const { defaultBrowserType: _motor, ...pixel } = devices["Pixel 7"];
  void _motor;
  test.use({ ...pixel, viewport: { width: 390, height: 844 } });

  test("un toque en el semáforo abre la burbuja fija, no la ficha; tocar fuera la cierra", async ({
    page,
  }) => {
    await entrar(page);
    const icono = page.locator("[data-semaforo='amarillo']:visible").first();
    await esperarHidratacion(icono);
    const burbuja = page.locator(`[id="${await icono.getAttribute("aria-describedby")}"]`);
    const url = page.url();
    await icono.tap();
    await expect(burbuja).toBeVisible();
    await expect(burbuja).toHaveAttribute("data-estado", "fija");
    await expect(burbuja).toContainText("Le falta");
    await page.waitForTimeout(600);
    expect(page.url()).toBe(url);
    await expect(page.getByRole("heading", { name: /Paciente Prueba Protocolo/ })).toHaveCount(0);
    // Toque fuera: se cierra (y tampoco abre la ficha, porque fue en el encabezado).
    await page.touchscreen.tap(195, 30);
    await expect(burbuja).toBeHidden();
  });
});
