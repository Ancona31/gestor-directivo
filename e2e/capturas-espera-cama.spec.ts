import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { haySupabase, ipDePrueba, psql } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { camasDelCatalogo, pacienteEn } from "./apoyo/salidas";

/**
 * Capturas de "esperando cama en Urgencias" (docs/capturas/f1-espera-cama/), 390 y 1440, claro y
 * oscuro: el paso de la cama del ingreso, el censo (lista, tabla y filtro «Espera»), la ficha (y
 * cambiar dónde espera), Hoy en el piso y la portada de la entrega. Solo con CAPTURAS_ESPERA=1.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_ESPERA, "Solo con CAPTURAS_ESPERA=1");
test.setTimeout(300_000);
const DIR = resolve("docs/capturas/f1-espera-cama");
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
const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};
function esperaDesdeHace(estanciaId: string, horas: number, detalle = "") {
  psql(`update public.esperas_de_cama set desde = now() - interval '${Number(horas)} hours',
               detalle = nullif('${detalle.replace(/'/g, "")}', '')
         where estancia_id = '${uuid(estanciaId)}' and hasta is null`);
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
    await camasDelCatalogo(s, ["101", "102", "103"]);
    await pacienteEn(s, { nombre: "Paciente Prueba Piso", cama: "101" });
    await pacienteEn(s, { nombre: "Paciente Prueba Sala", cama: "102" });
    const largo = await pacienteEn(s, { nombre: "Paciente Prueba Espera Larga" });
    const pasillo = await pacienteEn(s, { nombre: "Paciente Prueba Pasillo" });
    await pacienteEn(s, { nombre: "Paciente Prueba Recién Llegado" });
    esperaDesdeHace(largo.estanciaId, 19);
    esperaDesdeHace(pasillo.estanciaId, 5, "Pasillo 1");
    await entrarComoResidente(page, s);

    // Ingreso: el paso de la cama con "Sin cama · espera en Urgencias".
    await abrir(page, "/censo/ingresar?via=urgencias");
    await boton(page, /Escribir a mano/).click();
    await page.getByLabel("Nombre completo").fill("Paciente Prueba Nuevo");
    await boton(page, "Continuar").click();
    await page.getByRole("dialog").getByLabel("NSS").fill("9912345678");
    await boton(page, "Continuar").click();
    await page.getByRole("dialog").getByLabel("Agregado").fill("1M1980OR");
    await boton(page, "Continuar").click();
    await boton(page, /Fractura de la epífisis inferior del radio/).click();
    await page.getByRole("dialog").getByLabel("Complemento diagnóstico").fill("Fractura de radio");
    await boton(page, "Continuar").click();
    await boton(page, /Izquierdo/).click();
    await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
    await page.getByRole("dialog").getByLabel("¿Dónde espera? (opcional)").fill("Camilla 4");
    await foto(page, n("01-ingreso-sin-cama"));

    // Censo: lista o tabla con la ubicación y el tiempo; filtro "Espera".
    await abrir(page, "/censo");
    await expect(
      page.locator("[data-espera-cama]:visible, [data-celda-espera]:visible").first(),
    ).toBeVisible({ timeout: 20_000 });
    await foto(page, n("02-censo-espera"));
    if (ancho === 1440) {
      // Escritorio: el filtro «Estado › En espera de cama» (el más antiguo primero).
      await page
        .locator("button:visible", { hasText: /^Estado$/ })
        .first()
        .click();
      await page
        .getByRole("menuitem", { name: /Espera cama/ })
        .first()
        .click();
      await page.waitForTimeout(300);
      await foto(page, n("03-censo-filtro-espera"));
    }

    // Ficha: dónde espera y cuánto (más de 8 h en tono de atención) y "Cambiar dónde espera".
    await abrir(page, `/censo?paciente=${largo.estanciaId}`);
    const tarjeta = page.locator("[data-tarjeta-espera]:visible");
    await expect(tarjeta).toBeVisible({ timeout: 20_000 });
    await foto(page, n("04-ficha-espera"));
    await tarjeta.getByRole("button", { name: "Cambiar dónde espera" }).click();
    await expect(tarjeta.locator("[data-editar-espera]")).toBeVisible();
    await foto(page, n("05-ficha-cambiar-donde"));

    // Hoy en el piso: la cifra con su alerta y la lista.
    await abrir(page, "/hoy");
    const cifra = page.getByRole("button", { name: /esperando cama/ });
    await expect(cifra).toBeVisible({ timeout: 20_000 });
    await foto(page, n("06-hoy-espera"));
    await cifra.click();
    await expect(page.getByRole("dialog", { name: /Esperando cama/ })).toBeVisible();
    await foto(page, n("07-hoy-lista-espera"));

    // Entrega: la portada de ingresos con dónde y cuánto.
    await abrir(page, "/hoy/entrega");
    await expect(pregunta(page)).toHaveText(/^Ingresos de la guardia/, { timeout: 20_000 });
    await foto(page, n("08-entrega-portada"));
    await ctx.close();
  });
}
