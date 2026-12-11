import { resolve } from "node:path";
import { test, type Browser, type Page } from "@playwright/test";
import { guardarCaptura } from "./apoyo/captura";
import { abrirPorProgramar, detalleDelPaciente, salirDelCajon } from "./apoyo/mi-servicio";

/**
 * Capturas de Q2T (tablero del servicio de Quirófano con datos ficticios) a 1280 y 390, claro y
 * oscuro, para comparar con la maqueta aprobada `docs/maquetas/quirofano-servicio.html`.
 * Solo con CAPTURAS_Q2T=1.
 */
test.skip(!process.env.CAPTURAS_Q2T, "Solo con CAPTURAS_Q2T=1");
test.setTimeout(240_000);

const RAIZ = resolve("docs/capturas/q2t-tablero");

async function abrir(navegador: Browser, ancho: number, oscuro: boolean): Promise<Page> {
  const telefono = ancho < 600;
  const ctx = await navegador.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    hasTouch: telefono,
    isMobile: telefono,
    colorScheme: oscuro ? "dark" : "light",
  });
  const page = await ctx.newPage();
  await page.goto("/muestra/quirofano");
  await page.waitForTimeout(600);
  return page;
}

const foto = async (page: Page, nombre: string, completa = false) => {
  await page.waitForTimeout(450);
  await guardarCaptura(page, `${RAIZ}/${nombre}`, { completa });
};

for (const oscuro of [false, true]) {
  const tema = oscuro ? "oscuro" : "claro";

  test(`1280 ${tema}`, async ({ browser }) => {
    const page = await abrir(browser, 1280, oscuro);
    await foto(page, `1280-${tema}-semana`);
    await page.locator(".qx-cx[data-cirugia]", { hasText: "María Candelaria Chi Pool" }).click();
    await foto(page, `1280-${tema}-detalle`);
    await page.keyboard.press("Escape");
    // Arrastre en curso (QY: desde el cajón, que se quita solo): la copia y los destinos iluminados.
    await abrirPorProgramar(page);
    const fila = page.locator('[data-fila-cola="p3"]');
    const b = (await fila.boundingBox())!;
    await page.mouse.move(b.x + 60, b.y + 20);
    await page.mouse.down();
    await page.mouse.move(b.x + 80, b.y + 30, { steps: 3 });
    await salirDelCajon(page, fila, b.y + 30);
    const d = (await page.locator('[data-celda="2026-12-16|sala-1|vespertino"]').boundingBox())!;
    await page.mouse.move(d.x + d.width / 2, d.y + 20, { steps: 10 });
    await foto(page, `1280-${tema}-arrastre`);
    await page.mouse.up();
    await page
      .getByRole("dialog", { name: "Programar" })
      .getByRole("button", { name: "2 h", exact: true })
      .click();
    await foto(page, `1280-${tema}-hoja-programar`);
    await page
      .getByRole("dialog", { name: "Programar" })
      .getByRole("button", { name: "Cancelar" })
      .last()
      .click();
    await abrirPorProgramar(page);
    await page
      .getByRole("group", { name: "Cola" })
      .getByRole("button", { name: /Externa/ })
      .click();
    await page.getByRole("button", { name: /^Incapacidad, / }).click();
    await page
      .getByRole("group", { name: "Vista del calendario" })
      .getByRole("button", { name: "Día" })
      .click();
    await foto(page, `1280-${tema}-dia-y-externa`);
    await page
      .getByRole("group", { name: "Vista del calendario" })
      .getByRole("button", { name: "Mes" })
      .click();
    await foto(page, `1280-${tema}-mes`);
    await page.context().close();
  });

  test(`390 ${tema}`, async ({ browser }) => {
    const page = await abrir(browser, 390, oscuro);
    await foto(page, `390-${tema}-semana`);
    await page
      .getByRole("group", { name: "Vista del calendario" })
      .getByRole("button", { name: "Día" })
      .click();
    await foto(page, `390-${tema}-dia`, true);
    await abrirPorProgramar(page);
    await foto(page, `390-${tema}-cola`);
    await detalleDelPaciente(page, page.locator('[data-fila-cola="p1"]'));
    await foto(page, `390-${tema}-detalle`);
    await page.context().close();
  });
}
