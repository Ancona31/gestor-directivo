import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { camasDelCatalogo, fijarUnidadesDestino, pacienteEn } from "./apoyo/salidas";

/**
 * Capturas de "¿Se guarda su cama?" (docs/capturas/f1-fuera-cama/), 390 y 1440, claro y oscuro:
 * la pregunta, el resumen en ambos casos, la ficha fuera sin cama, el selector de cama con la
 * apartada (y su confirmación) y "Regresó" pidiendo cama. Solo con CAPTURAS_FUERA_CAMA=1.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_FUERA_CAMA, "Solo con CAPTURAS_FUERA_CAMA=1");
test.setTimeout(300_000);
const DIR = resolve("docs/capturas/f1-fuera-cama");
mkdirSync(DIR, { recursive: true });

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const boton = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
async function foto(page: Page, n: string) {
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${DIR}/${n}.jpg`, type: "jpeg", quality: 74 });
}
async function abrir(page: Page, ruta: string) {
  await page.goto(ruta);
  await page.waitForLoadState("load");
}

for (const [ancho, alto, tema] of [
  [390, 844, "light"],
  [390, 844, "dark"],
  [1440, 900, "light"],
  [1440, 900, "dark"],
] as const) {
  test(`capturas ${ancho} ${tema}`, async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: alto },
      deviceScaleFactor: ancho === 390 ? 2 : 1,
      colorScheme: tema,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    const n = (x: string) => `${ancho}-${tema === "light" ? "claro" : "oscuro"}-${x}`;
    const s = await sembrarCensoIngreso();
    await camasDelCatalogo(s, ["101", "102", "103", "104", "105"]);
    fijarUnidadesDestino(s.servicioId, ["HGZ de prueba 1", "UMAE de prueba"]);
    const guarda = await pacienteEn(s, { nombre: "Paciente Prueba Guarda", cama: "101" });
    const libera = await pacienteEn(s, { nombre: "Paciente Prueba Libera", cama: "102" });
    const apartada = await pacienteEn(s, { nombre: "Paciente Prueba Apartada", cama: "103" });
    const mueve = await pacienteEn(s, { nombre: "Paciente Prueba Mueve", cama: "104" });
    await pacienteEn(s, { nombre: "Paciente Prueba Sala", cama: "105" });
    const c = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
    const { error } = await c.schema("app").rpc("fn_sale_de_unidad", {
      p_estancia: apartada.estanciaId,
      p_destino: "UMAE de prueba",
      p_motivo: "interconsulta",
      p_guarda_cama: true,
    } as never);
    if (error) throw new Error(error.message);
    await entrarComoResidente(page, s);

    // La pregunta y el resumen al guardar.
    await abrir(page, `/censo/${guarda.estanciaId}/fuera`);
    await expect(pregunta(page)).toHaveText("¿A qué unidad va?", { timeout: 20_000 });
    await boton(page, /^HGZ de prueba 1/).click();
    await boton(page, /^Estudio/).click();
    await boton(page, /^Ahora/).click();
    await expect(pregunta(page)).toHaveText("¿Se guarda su cama?");
    await foto(page, n("01-pregunta-cama"));
    await boton(page, /^Se guarda/).click();
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await foto(page, n("02-resumen-se-guarda"));

    // El resumen al liberar, y su "Hecho".
    await abrir(page, `/censo/${libera.estanciaId}/fuera`);
    await expect(pregunta(page)).toHaveText("¿A qué unidad va?", { timeout: 20_000 });
    await boton(page, /^HGZ de prueba 1/).click();
    await boton(page, /^Estudio/).click();
    await boton(page, /^Ahora/).click();
    await boton(page, /^Se libera/).click();
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await foto(page, n("03-resumen-se-libera"));
    await boton(page, "Registrar salida").click();
    await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
      "Fuera de la unidad",
    );
    await foto(page, n("04-hecho-se-libera"));

    // La ficha fuera sin cama y el censo con su marca.
    await abrir(page, `/censo?paciente=${libera.estanciaId}`);
    await expect(page.locator("[data-tarjeta-fuera]:visible")).toBeVisible({ timeout: 20_000 });
    await foto(page, n("05-ficha-fuera-sin-cama"));
    // La ficha con la cama apartada: "Liberar su cama" y su confirmación en la tarjeta.
    await abrir(page, `/censo?paciente=${apartada.estanciaId}`);
    const tarjeta = page.locator("[data-tarjeta-fuera]:visible");
    await expect(tarjeta).toBeVisible({ timeout: 20_000 });
    await tarjeta.getByRole("button", { name: "Liberar su cama" }).click();
    await expect(tarjeta.locator("[data-confirmar-liberar]")).toBeVisible();
    await foto(page, n("06-ficha-liberar-confirmar"));
    await abrir(page, "/censo");
    await expect(page.locator("[data-fuera-sin-cama]:visible").first()).toBeVisible({
      timeout: 20_000,
    });
    await foto(page, n("07-censo-sin-cama"));

    // El selector de cama con la apartada y su confirmación integrada.
    await abrir(page, `/censo/${mueve.estanciaId}/cama`);
    await expect(pregunta(page)).toHaveText("¿A qué cama?", { timeout: 20_000 });
    await foto(page, n("08-selector-apartada"));
    const fila = actual(page).locator("[data-cama-apartada='103']");
    await fila.getByRole("button", { name: "Liberar y usar la cama 103" }).click();
    await expect(fila.locator("[data-confirmar-liberar]")).toBeVisible();
    await fila.scrollIntoViewIfNeeded();
    await foto(page, n("09-selector-liberar-y-usar"));

    // "Regresó" pidiendo cama (la suya, 102, sigue libre y va primero).
    await abrir(page, `/censo/${libera.estanciaId}/regreso?hora=ahora`);
    await expect(pregunta(page)).toHaveText("¿A qué cama regresa?", { timeout: 20_000 });
    await foto(page, n("10-regreso-pide-cama"));
    await ctx.close();
  });
}
