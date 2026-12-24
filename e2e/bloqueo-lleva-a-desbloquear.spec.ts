import { expect, test, type Page } from "@playwright/test";
import { desbloqueoLento, vigilarALaVista } from "./apoyo/a-la-vista";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  envejecerSesion,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  sesionesDe,
} from "./apoyo/supabase";

/**
 * La sesión se bloqueó en la base y la app se entera al leer algo o al volver a la pestaña: va a
 * desbloquear, sin nombres a la vista mientras llega, y al poner el PIN regresa. «No se pudo
 * comprobar» no saca a nadie. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(90_000);
// Sin service worker: la carga de desbloqueo pasa por la red que la prueba retiene.
test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function enElCenso(page: Page) {
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Bloqueo ${s.sufijo}`;
  await pacienteEn(s, { nombre, cama: "231", pendientes: ["curacion"] });
  await entrarComoResidente(page, s);
  await page.goto("/censo");
  const fila = page.getByRole("button", { name: new RegExp(nombre) });
  await esperarHidratacion(fila);
  await page.waitForLoadState("networkidle");
  const bloquear = async () => {
    for (const x of await sesionesDe(s.servicioId)) if (!x.revocada_en) envejecerSesion(x.id, 16);
  };
  return { fila, nombre, bloquear, alaVista: page.getByText(nombre).filter({ visible: true }) };
}

const volverALaPestana = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

for (const como of ["al abrir una ficha", "al volver a la pestaña"] as const)
  test(`bloqueada, ${como}: a desbloquear, sin nombres, y con el PIN regresa`, async ({ page }) => {
    const { fila, nombre, bloquear, alaVista } = await enElCenso(page);
    // La pantalla de desbloqueo tarda: mientras tanto tampoco se ve a nadie.
    const cargas = await desbloqueoLento(page);
    const visto = await vigilarALaVista(page, nombre);
    await expect.poll(() => visto()?.nombres).toBeGreaterThan(0);
    await bloquear();
    if (como === "al abrir una ficha") await fila.click();
    else await volverALaPestana(page);
    await expect.poll(visto).toEqual({ nombres: 0, fotos: 0 });
    await expect(page).toHaveURL(/\/desbloquear\?siguiente=%2Fcenso$/);
    await expect(alaVista).toHaveCount(0);
    // Un solo salto, y se queda ahí.
    await page.waitForLoadState("networkidle");
    await volverALaPestana(page);
    await page.waitForTimeout(1_000);
    expect(cargas()).toBeLessThanOrEqual(1);
    await expect(page).toHaveURL(/\/desbloquear/);
    await page.getByLabel("Tu PIN").fill(PIN_DE_PRUEBA);
    await expect(page).toHaveURL(/\/censo$/);
    await expect(alaVista.first()).toBeVisible();
  });

test("«no se pudo comprobar» no saca a nadie ni oculta nada", async ({ page }) => {
  const { fila, alaVista } = await enElCenso(page);
  const falla = { ok: false, error: "No pudimos comprobar tu acceso. Vuelve a intentarlo." };
  await page.route("**/api/actividad", (r) =>
    r.fulfill({ status: 503, json: { estado: "sin_leer" } }),
  );
  await page.route("**/api/censo/**", (r) => r.fulfill({ status: 503, json: falla }));
  await fila.click();
  await expect(page.locator("[data-error-lectura]:visible").first()).toContainText(
    "No pudimos comprobar tu acceso",
  );
  await volverALaPestana(page);
  await page.waitForTimeout(1_500);
  await expect(page).toHaveURL(/\/censo/);
  await expect(page.locator("[data-cubierta-sesion]")).toHaveCount(0);
  await expect(alaVista.first()).toBeVisible();
});
