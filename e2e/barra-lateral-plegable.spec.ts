import { expect, test, type Page } from "@playwright/test";

// Barra lateral plegable (muestra, datos ficticios). Defecto del 16 dic: en iPad como app instalada
// la barra quedaba bajo la barra de estado (el botón de plegar no recibía el toque) y en iPhone
// acostado bajo la cámara. Donde haya botón, el toque pliega y despliega siempre; el contenido
// nunca queda debajo; en el teléfono vertical no hay botón.

async function medir(page: Page) {
  return page.evaluate(() => {
    const nav = document.querySelector("nav[data-barra-lateral]")!.getBoundingClientRect();
    const escena = document.querySelector<HTMLElement>("[data-escena]")!;
    const inicioContenido =
      escena.getBoundingClientRect().left + parseFloat(getComputedStyle(escena).paddingLeft);
    const boton = [...document.querySelectorAll("[data-plegar-barra]")].find(
      (b) => b.getClientRects().length > 0,
    );
    const r = boton?.getBoundingClientRect();
    const encima = r
      ? document
          .elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          ?.closest("[data-plegar-barra]") === boton
      : false;
    return {
      ancho: Math.round(nav.width),
      top: nav.top,
      fondo: nav.bottom,
      altoVentana: window.innerHeight,
      left: nav.left,
      derecha: nav.right,
      inicioContenido,
      encima,
    };
  });
}

async function zonaSegura(page: Page, insets: Record<string, number>) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride" as never, { insets } as never);
}

test.describe("teléfono vertical", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("no hay botón de plegar (no hay barra lateral)", async ({ page }) => {
    await page.goto("/muestra");
    await expect(page.locator("[data-plegar-barra]:visible")).toHaveCount(0);
  });
});

for (const [nombre, viewport, insets] of [
  [
    "iPad vertical, app instalada",
    { width: 820, height: 1180 },
    { top: 24, bottom: 20, left: 0, right: 0 },
  ],
  [
    "iPad horizontal, app instalada",
    { width: 1180, height: 820 },
    { top: 24, bottom: 20, left: 0, right: 0 },
  ],
  ["iPhone acostado", { width: 932, height: 430 }, { top: 0, bottom: 21, left: 59, right: 59 }],
] as const) {
  test.describe(nombre, () => {
    test.use({ viewport, hasTouch: true });

    test("el toque pliega y despliega, fuera de la zona segura y sin tapar el contenido", async ({
      page,
    }) => {
      await zonaSegura(page, insets);
      // Almacenamiento bloqueado: la barra cambia igual (solo no se recuerda).
      await page.addInitScript(() => {
        Storage.prototype.setItem = () => {
          throw new Error("bloqueado");
        };
      });
      await page.goto("/muestra");
      const boton = page.locator("[data-plegar-barra]:visible");
      await expect(boton).toHaveCount(1);

      const antes = await medir(page);
      for (let i = 0; i < 2; i++) {
        await boton.tap();
        await expect.poll(async () => (await medir(page)).ancho).not.toBe(antes.ancho);
        await page.waitForTimeout(600);
        const m = await medir(page);
        expect(m.encima).toBe(true);
        expect(m.top).toBeGreaterThanOrEqual(insets.top + 10);
        expect(m.left).toBeGreaterThanOrEqual(insets.left + 10);
        expect(m.inicioContenido).toBeGreaterThanOrEqual(m.derecha);
        // A todo el alto (abierta o plegada), no encogida a sus íconos.
        expect(Math.abs(m.fondo - (m.altoVentana - insets.bottom - 10))).toBeLessThanOrEqual(1);
        await boton.tap();
        await expect.poll(async () => (await medir(page)).ancho).toBe(antes.ancho);
        await page.waitForTimeout(600);
        const n = await medir(page);
        expect(n.inicioContenido).toBeGreaterThanOrEqual(n.derecha);
        expect(Math.abs(n.fondo - (n.altoVentana - insets.bottom - 10))).toBeLessThanOrEqual(1);
      }
    });
  });
}
