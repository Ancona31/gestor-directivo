import { expect, test } from "@playwright/test";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * Foco del diálogo «Capturar laboratorios» con el teléfono ocupado (f1-cierre-piso, punto 7a;
 * causa de la intermitencia de e2e/censo-adjuntos «laboratorios»): «Agregar otro» y los atajos del
 * día ponían el foco con un temporizador; con el hilo principal cargado llegaba tarde y se lo
 * quitaba al campo donde ya se escribía (el valor caía en el nombre). Aquí la carga se emula
 * retrasando los temporizadores de 0 ms (como los retrasa un teléfono ocupado): quien toca
 * «Valor» y escribe un momento después lo escribe en «Valor».
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });

const PACIENTE = "Paciente Prueba Foco Labs";

test("con los temporizadores atrasados, el valor no salta al nombre ni a otro renglón", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  const d = await dispositivoDe(j.servicioId, j.residente);
  const { error } = await d.schema("app").rpc("fn_ingresar_paciente", {
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: PACIENTE,
    p_via_ingreso: "urgencias",
    p_nss: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10),
    p_agregado: "1M1980OR",
    p_diagnostico_texto: "Fractura de prueba",
    p_cama: "FL-1",
  });
  expect(error).toBeNull();
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/censo");
  await page
    .locator("tr[data-clave]", { hasText: PACIENTE })
    .locator('td[data-columna="numero"]')
    .click();
  const ficha = page.getByRole("complementary", { name: PACIENTE });
  const pestana = ficha.getByRole("radio", { name: /^Estudios y laboratorios/ });
  await pestana.evaluate((r: HTMLInputElement) => r.click());
  await expect(pestana).toBeChecked();
  // Desde aquí, el hilo principal «ocupado»: los temporizadores de 0 ms llegan 400 ms tarde.
  await page.evaluate(() => {
    const original = window.setTimeout.bind(window);
    window.setTimeout = ((fn: TimerHandler, ms?: number, ...r: unknown[]) =>
      original(fn, ms ? ms : 400, ...r)) as typeof window.setTimeout;
  });
  await ficha.getByRole("button", { name: "Capturar laboratorios" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Capturar laboratorios" });
  await expect(tarjeta).toBeVisible();

  // «Agregar otro»: el nombre recibe el foco en el mismo toque. Quien toca «Valor» enseguida y
  // escribe un momento después lo escribe en «Valor» (antes, el foco tardío volvía al nombre).
  await tarjeta.getByRole("button", { name: "Agregar otro" }).click();
  await expect(tarjeta.getByLabel("Nombre del laboratorio")).toBeFocused({ timeout: 300 });
  await tarjeta.getByLabel("Valor").click();
  await page.waitForTimeout(700);
  await page.keyboard.insertText("< 0.01");
  await tarjeta.getByLabel("Nombre del laboratorio").click();
  await page.keyboard.insertText("Troponina I");
  await expect(tarjeta.getByLabel("Nombre del laboratorio")).toHaveValue("Troponina I");
  await expect(tarjeta.getByLabel("Valor")).toHaveValue("< 0.01");

  // «Hoy»: el foco va al primer renglón vacío en el mismo toque; tocar otro campo y escribir un
  // momento después lo escribe ahí.
  await tarjeta.getByRole("radio", { name: "Hoy", exact: true }).click();
  await tarjeta.getByLabel("Unidad").click();
  await page.waitForTimeout(700);
  await page.keyboard.insertText("ng/mL");
  await expect(tarjeta.getByLabel("Unidad")).toHaveValue("ng/mL");
  await expect(tarjeta.locator("input[data-bateria-campo]").first()).toHaveValue("");
  await ctx.close();
});
