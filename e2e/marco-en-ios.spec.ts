import { expect, test, type Page } from "@playwright/test";

// El marco en la app instalada de iPad y iPhone (muestra, datos ficticios). Defectos del 16 dic:
//  - en la ventana de iPadOS el sistema pinta hora, fecha y nombre de la app encima del contenido
//    con env(safe-area-inset-top) en 0: el botón de plegar quedaba debajo;
//  - al estirar la página más allá del final (rebote de iOS) lo fijo se movía, se veía dónde
//    termina el color de la app y la barra de pestañas quedaba a media pantalla.

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const IPAD =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

/** Como la app instalada de iOS: navigator.standalone (lo lee el guion del <head>). */
async function instalada(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "standalone", { get: () => true });
  });
}

test.describe("iPad, app instalada en ventana (zona segura superior en 0)", () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, userAgent: IPAD });

  test("el botón de plegar y el contenido quedan libres de una franja superior de 32 px", async ({
    page,
  }) => {
    await instalada(page);
    await page.goto("/muestra");
    await expect(page.locator("html")).toHaveAttribute("data-instalada", "");
    const boton = page.locator("[data-plegar-barra]:visible");
    for (let i = 0; i < 2; i++) {
      await page.waitForTimeout(600);
      const r = (await boton.boundingBox())!;
      expect(r.y).toBeGreaterThanOrEqual(32);
      const encima = await page.evaluate(
        ([x, y]) => !!document.elementFromPoint(x, y)?.closest("[data-plegar-barra]"),
        [r.x + r.width / 2, r.y + r.height / 2],
      );
      expect(encima).toBe(true);
      const nav = (await page.locator("nav[data-barra-lateral]").boundingBox())!;
      expect(nav.y).toBeGreaterThanOrEqual(32);
      expect(Math.abs(nav.y + nav.height - (820 - 10))).toBeLessThanOrEqual(1);
      await boton.tap();
    }
    // La franja del sistema tapa lo que se desplaza por debajo.
    const franja = (await page.locator("[data-franja-sistema]").boundingBox())!;
    expect(franja.y).toBe(0);
    expect(franja.height).toBeGreaterThanOrEqual(32);
  });
});

test.describe("iPhone, app instalada", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent: IPHONE,
  });

  test("sin rebote y con el fondo de la app en <html>", async ({ page }) => {
    await page.goto("/muestra");
    const estilos = await page.evaluate(() => ({
      html: getComputedStyle(document.documentElement).overscrollBehaviorY,
      body: getComputedStyle(document.body).overscrollBehaviorY,
      fondo: getComputedStyle(document.documentElement).backgroundColor,
    }));
    expect(estilos.html).toBe("none");
    expect(estilos.body).toBe("none");
    expect(estilos.fondo).not.toMatch(/^rgba\(0, 0, 0, 0\)$|^rgb\(255, 255, 255\)$/);
  });

  test("la barra de pestañas queda pegada abajo aunque visualViewport reporte el rebote", async ({
    page,
  }) => {
    await instalada(page);
    // El rebote, como lo reporta WebKit: lo visible movido y la página fuera de sus límites.
    await page.addInitScript(() => {
      const w = window as unknown as { __rebote: number };
      w.__rebote = 0;
      const vv = window.visualViewport!;
      const original = Object.getOwnPropertyDescriptor(VisualViewport.prototype, "offsetTop")!;
      Object.defineProperty(vv, "offsetTop", {
        get: () => (w.__rebote ? w.__rebote : original.get!.call(vv)),
      });
      const scrollY = Object.getOwnPropertyDescriptor(window, "scrollY")!;
      Object.defineProperty(window, "scrollY", {
        get: () => (w.__rebote ? -w.__rebote : scrollY.get!.call(window)),
      });
    });
    await page.goto("/muestra");
    const barra = page.locator("nav[data-fijo-abajo]");
    await expect(barra).toBeVisible();
    const fondo = async () => (await barra.boundingBox())!.y + (await barra.boundingBox())!.height;
    const alto = 844;
    expect(Math.abs((await fondo()) - alto)).toBeLessThanOrEqual(1);

    for (const rebote of [-160, 120, -40, 300]) {
      await page.evaluate((r) => {
        (window as unknown as { __rebote: number }).__rebote = r;
        window.visualViewport!.dispatchEvent(new Event("scroll"));
        window.visualViewport!.dispatchEvent(new Event("resize"));
        window.dispatchEvent(new Event("scroll"));
      }, rebote);
      await page.waitForTimeout(150);
      expect(Math.abs((await fondo()) - alto)).toBeLessThanOrEqual(1);
      expect(
        await page.evaluate(() =>
          document.documentElement.style.getPropertyValue("--desfase-viewport"),
        ),
      ).toBe("");
    }
    // Termina el rebote: sigue abajo.
    await page.evaluate(() => {
      (window as unknown as { __rebote: number }).__rebote = 0;
      window.dispatchEvent(new Event("scroll"));
    });
    await page.waitForTimeout(500);
    expect(Math.abs((await fondo()) - alto)).toBeLessThanOrEqual(1);
  });
});
