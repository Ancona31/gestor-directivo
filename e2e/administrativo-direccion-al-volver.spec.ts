import { expect, test, type Page } from "@playwright/test";
import { entrarJefe, sembrarMiServicio } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";

/**
 * En el calendario del servicio se ve lo que dice la dirección, también al volver con «atrás» después de
 * cambiar de día y de vista sin pasar por el servidor. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 1280, height: 860 }, actionTimeout: 15_000 });
const T = { timeout: 30_000 };

async function seVe(page: Page, periodo: string, fecha: string) {
  await expect(page.locator(".ca-periodo:visible")).toHaveText(periodo, T);
  await expect.poll(() => new URL(page.url()).searchParams.get("fecha"), T).toBe(fecha);
}

test("al volver al calendario, el día y la vista son los de la dirección", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const { j } = await sembrarMiServicio();
  await entrarJefe(page, j);
  await page.goto("/administrativo?vista=mes&fecha=2027-03-10");
  const dia = page.getByRole("radio", { name: "Día", exact: true });
  await esperarHidratacion(dia);
  // Se toca su letrero, como lo hace una persona: el botón de radio está oculto debajo.
  await page.locator("label").filter({ has: dia }).click();
  await expect(dia).toBeChecked();
  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  const periodo = (await page.locator(".ca-periodo:visible").textContent()) ?? "";
  expect(periodo).toContain("11");
  await seVe(page, periodo, "2027-03-11");

  // Más pantallas de las que el navegador de la app guarda montadas, y de regreso con «atrás».
  const rutas = ["/mas", "/censo", "/jefatura", "/quirofano", "/configuracion", "/mas"];
  for (const ruta of rutas) {
    await page.evaluate(
      (r) =>
        (window as unknown as { next: { router: { push(r: string): void } } }).next.router.push(r),
      ruta,
    );
    await expect(page).toHaveURL((u) => u.pathname === ruta, T);
    await page.waitForLoadState("networkidle");
  }
  for (const ruta of ["/configuracion", "/quirofano", "/jefatura", "/censo", "/mas"]) {
    await page.goBack();
    await expect(page).toHaveURL((u) => u.pathname === ruta, T);
  }
  await page.goBack();
  await seVe(page, periodo, "2027-03-11");
  // Y así se queda cuando llega la lectura.
  await page.waitForTimeout(2_000);
  await seVe(page, periodo, "2027-03-11");
});
