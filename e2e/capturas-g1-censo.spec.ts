import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium, devices, expect, test, type Browser, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Capturas de g1 (entrevista del 2 dic, puntos 32–39): el modal «Imprimir censo» con la vista
 * previa del PDF real a 1280 y 390 px y la burbuja de las alertas (cursor y toque). Modo claro, con
 * la demo de datos ficticios sembrada (`scripts/demo.sh simular` y `sembrar`). Con el Chromium
 * completo (trae visor de PDF: la vista previa se ve). Solo con CAPTURAS_G1=1. Van a
 * docs/capturas/g1-censo-impresion-y-burbuja/.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_G1, "Solo con CAPTURAS_G1=1 y la demo sembrada");
test.describe.configure({ mode: "serial" });
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/g1-censo-impresion-y-burbuja");
const CHROMIUM_LOCAL = "/opt/pw-browsers/chromium";
const RESIDENTE = "Sofía Dzul Canul";

function servicioDemo(): string {
  return psql(
    `select s.id from public.servicios s join public.personal p on p.servicio_id = s.id
      where p.tipo = 'jefe' and s.nombre = 'Traumatología y Ortopedia' limit 1`,
  );
}

async function foto(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

async function lanzar() {
  return chromium.launch(
    !process.env.CI ? { executablePath: CHROMIUM_LOCAL } : { channel: "chromium" },
  );
}

async function entrar(navegador: Browser, ancho: number) {
  const telefono = ancho < 600;
  const { defaultBrowserType: _m, ...iphone } = devices["iPhone 15"];
  void _m;
  const ctx = await navegador.newContext({
    ...(telefono ? iphone : {}),
    baseURL: `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  await page.goto(`/e/${await crearEnlacePersona(servicioDemo(), RESIDENTE)}`);
  await page.waitForURL(/\/(hoy|inicio)$/, { timeout: 30_000 });
  await page.goto("/censo");
  await esperarHidratacion(
    telefono
      ? page.getByRole("button", { name: "Opciones del censo" })
      : page.getByRole("button", { name: "Imprimir censo" }),
  );
  return { ctx, page };
}

async function modalListo(page: Page) {
  const modal = page.getByRole("dialog", { name: "Imprimir censo" });
  await expect(modal).toBeVisible();
  await expect(modal.locator("[data-vista-previa]")).not.toHaveAttribute("aria-busy", "true", {
    timeout: 60_000,
  });
  return modal;
}

test.beforeAll(() => {
  const s = servicioDemo();
  psql(
    `update public.vistas_de_censo set vista = null, pestana = 'oficial', impreso = null where servicio_id = '${s}'`,
  );
});

test("escritorio 1280: modal con la vista previa y la burbuja", async () => {
  const navegador = await lanzar();
  try {
    const { page } = await entrar(navegador, 1280);
    await page.getByRole("button", { name: "Imprimir censo" }).click();
    let modal = await modalListo(page);
    await foto(page, "escritorio-1280-modal-imprimir");
    await modal.getByRole("radio", { name: "Banda" }).check({ force: true });
    await modal.getByRole("radio", { name: "Más" }).check({ force: true });
    modal = await modalListo(page);
    await foto(page, "escritorio-1280-modal-banda-mas");
    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();

    // Burbuja: cursor medio segundo sobre el triángulo «le falta algo».
    const icono = page.locator("table [data-semaforo='amarillo']").first();
    await icono.scrollIntoViewIfNeeded();
    const caja = (await icono.boundingBox())!;
    await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
    await expect(page.locator("[role=tooltip][data-estado=flotante]")).toBeVisible();
    await foto(page, "escritorio-1280-burbuja-le-falta");
    await page.mouse.move(5, 5);
    const grave = page.locator("table [data-burbuja-de='grave']").first();
    if (await grave.count()) {
      await grave.click();
      await expect(page.locator("[role=tooltip][data-estado=fija]")).toBeVisible();
      await foto(page, "escritorio-1280-burbuja-grave-fija");
    }
  } finally {
    await navegador.close();
  }
});

test("teléfono 390: hoja de imprimir y burbuja con el toque", async () => {
  const navegador = await lanzar();
  try {
    const { page } = await entrar(navegador, 390);
    await page.getByRole("button", { name: "Opciones del censo" }).click();
    await page.getByRole("menuitem", { name: "Imprimir censo" }).click();
    await modalListo(page);
    await foto(page, "telefono-390-hoja-imprimir");
    const cuerpo = page
      .getByRole("dialog", { name: "Imprimir censo" })
      .locator("[data-vista-previa]");
    await cuerpo.evaluate((el) => el.parentElement?.parentElement?.scrollBy(0, 400));
    await foto(page, "telefono-390-hoja-imprimir-opciones");
    await page.getByRole("button", { name: "Cerrar" }).click();

    const icono = page.locator("[data-semaforo='amarillo']:visible").first();
    await icono.scrollIntoViewIfNeeded();
    await icono.tap();
    await expect(page.locator("[role=tooltip][data-estado=fija]")).toBeVisible();
    await foto(page, "telefono-390-burbuja-toque");
  } finally {
    await navegador.close();
  }
});
