import { expect, test, type Page } from "@playwright/test";

// El marco en la app instalada de iPad y iPhone (muestra, datos ficticios). Defectos del 16 dic:
//  - en la ventana de iPadOS el sistema pinta hora, fecha y nombre de la app encima del contenido
//    con env(safe-area-inset-top) en 0: el botón de plegar quedaba debajo;
//  - al estirar la página más allá del final (rebote de iOS) lo fijo se movía, se veía dónde
//    termina el color de la app y la barra de pestañas quedaba a media pantalla;
//  - la barra de pestañas se quedaba a media pantalla tras plegar, desplegar o girar: la subía la
//    compensación por JavaScript (AnclaViewport) al leer un visualViewport incoherente. Ya no hay
//    compensación: la barra va fija al fondo con su zona segura, y nada que mida la mueve.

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

  test("la barra de pestañas queda al pie tras plegar, desplegar, girar y navegar, diga lo que diga visualViewport", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await instalada(page);
    // WebKit puede reportar un visualViewport incoherente un rato (al plegar o desplegar, al girar,
    // al volver de segundo plano, durante el rebote). La barra no debe depender de esas medidas.
    await page.addInitScript(() => {
      const w = window as unknown as { __vv?: { alto?: number; arriba?: number } };
      const proto = VisualViewport.prototype;
      const alto = Object.getOwnPropertyDescriptor(proto, "height")!;
      const arriba = Object.getOwnPropertyDescriptor(proto, "offsetTop")!;
      Object.defineProperty(proto, "height", {
        get() {
          return w.__vv?.alto ?? alto.get!.call(this);
        },
      });
      Object.defineProperty(proto, "offsetTop", {
        get() {
          return w.__vv?.arriba ?? arriba.get!.call(this);
        },
      });
    });
    const barra = page.locator("nav[data-fijo-abajo]");
    const alPie = async (paso: string) => {
      await page.waitForTimeout(250);
      const r = await page.evaluate(() => {
        const c = document.querySelector("nav[data-fijo-abajo]")!.getBoundingClientRect();
        return {
          fondo: c.bottom,
          alto: innerHeight,
          izquierda: c.left,
          ancho: c.width,
          anchoVentana: innerWidth,
          desfase: getComputedStyle(document.documentElement)
            .getPropertyValue("--desfase-viewport")
            .trim(),
        };
      });
      expect(Math.abs(r.fondo - r.alto), `${paso}: la barra toca el fondo`).toBeLessThanOrEqual(1);
      expect(r.izquierda, `${paso}: de orilla a orilla`).toBe(0);
      expect(Math.abs(r.ancho - r.anchoVentana), `${paso}: de orilla a orilla`).toBeLessThanOrEqual(
        1,
      );
      expect(r.desfase, `${paso}: sin compensación por JavaScript`).toBe("");
    };
    const absurdo = async (vv: { alto?: number; arriba?: number } | null) => {
      await page.evaluate((v) => {
        const w = window as unknown as { __vv?: unknown };
        if (v) w.__vv = v;
        else delete w.__vv;
        window.visualViewport!.dispatchEvent(new Event("resize"));
        window.visualViewport!.dispatchEvent(new Event("scroll"));
        window.dispatchEvent(new Event("resize"));
        window.dispatchEvent(new Event("scroll"));
      }, vv);
    };

    // Plegado (393 × 852), desplegado (700 × 850), girado (852 × 393; en teléfono acostado la
    // barra de pestañas sigue mientras el ancho sea de teléfono) y de vuelta.
    const tamanos = [
      { width: 393, height: 852 },
      { width: 700, height: 850 },
      { width: 393, height: 852 },
      { width: 740, height: 393 },
      { width: 393, height: 852 },
    ];
    for (const ruta of ["/muestra", "/muestra/censo", "/muestra/ajustes"]) {
      await page.setViewportSize(tamanos[0]);
      await page.goto(ruta);
      await expect(barra).toBeVisible();
      await alPie(`${ruta} al entrar`);
      for (const [i, t] of tamanos.entries()) {
        // Durante el cambio de tamaño, visualViewport sigue con el alto de antes.
        await absurdo({ alto: 520 });
        await page.setViewportSize(t);
        await alPie(`${ruta} tamaño ${i} (${t.width}×${t.height}) con alto visible viejo`);
        await absurdo({ alto: t.height + 300, arriba: 37 });
        await alPie(`${ruta} tamaño ${i} con alto visible absurdo y desplazado`);
        await absurdo({ alto: -50, arriba: -160 });
        await alPie(`${ruta} tamaño ${i} con valores negativos`);
        await absurdo(null);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await alPie(`${ruta} tamaño ${i} al fondo de la página`);
        await page.evaluate(() => window.scrollTo(0, 0));
      }
      // Volver de segundo plano.
      await page.evaluate(() => {
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new Event("pageshow"));
      });
      await alPie(`${ruta} al volver`);
    }
    // Y navegando con las pestañas (sin recargar), con el visualViewport desfasado.
    await absurdo({ alto: 400, arriba: 90 });
    await barra.getByRole("link", { name: "Censo" }).tap();
    await expect(page).toHaveURL(/\/muestra\/censo$/);
    await alPie("pestaña Censo");
    await barra.getByRole("link", { name: "Ajustes" }).tap();
    await expect(page).toHaveURL(/\/muestra\/ajustes$/);
    await alPie("pestaña Ajustes");
  });

  test("diagnóstico de pantalla: medidas en vivo y la barra de pestañas real", async ({ page }) => {
    await instalada(page);
    await page.goto("/muestra/diagnostico");
    const valor = (etiqueta: string) =>
      page.locator("dl > div", { has: page.getByText(etiqueta, { exact: true }) }).locator("dd");
    await expect(valor("innerWidth × innerHeight")).toHaveText("390 × 844");
    await expect(valor("navigator.standalone")).toHaveText("true");
    await expect(valor("--desfase-viewport")).toHaveText("(no existe)");
    await expect(valor("barra: hueco al fondo")).toHaveText(/^0 /);
    await expect(page.locator("nav[data-fijo-abajo]")).toBeVisible();
    await page.setViewportSize({ width: 700, height: 850 });
    await expect(valor("innerWidth × innerHeight")).toHaveText("700 × 850");
    await expect(valor("barra: hueco al fondo")).toHaveText(/^0 /);
  });
});
