import { expect, test, type CDPSession, type Locator, type Page } from "@playwright/test";

/**
 * Tablero del servicio de Quirófano con datos FICTICIOS (/muestra/quirofano, Q2T): arrastrar y
 * soltar con ratón (1280) y con el dedo (390, pulsación larga), mover al instante con «Deshacer»,
 * soltar donde no cabe, detalle que no se cierra al desplazar, sin Mes en el teléfono y sin
 * desplazamiento lateral de la página. «Hoy» de la muestra es fijo (10-dic-2026): no depende de la
 * fecha ni de la hora en que corre.
 */

const URL = "/muestra/quirofano";

const centro = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 30) };
};

/** «Por programar» es un cajón (QY): se abre con su botón y termina de entrar. */
async function abrirCola(page: Page) {
  await page.locator("[data-boton-por-programar]").filter({ visible: true }).first().click();
  await expect(page.locator("[data-cajon]")).toHaveAttribute("data-abierto", "");
  await page.waitForTimeout(450);
}

async function arrastrarRaton(
  page: Page,
  desde: Locator,
  hasta: Locator,
  alLlegar?: () => Promise<void>,
) {
  await desde.scrollIntoViewIfNeeded();
  const a = await centro(desde);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 12, a.y + 8, { steps: 3 });
  // Desde el cajón: al salir de él se quita solo y deja libre el tablero.
  if (await desde.evaluate((el) => !!el.closest("[data-cajon]"))) {
    const c = (await page.locator("[data-cajon]").boundingBox())!;
    await page.mouse.move(c.x + c.width + 40, a.y, { steps: 6 });
    await expect(page.locator("[data-cajon]")).not.toHaveAttribute("data-abierto", "");
  }
  await hasta.scrollIntoViewIfNeeded().catch(() => {});
  const b = await centro(hasta);
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await alLlegar?.();
  await page.mouse.up();
}

async function sinDesplazamientoLateral(page: Page) {
  const [ancho, ventana] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ]);
  expect(ancho).toBeLessThanOrEqual(ventana);
}

const celda = (page: Page, fecha: string, turno: string, sala = "sala-1") =>
  page.locator(`[data-celda="${fecha}|${sala}|${turno}"]`);
const tarjeta = (page: Page, paciente: string) =>
  page.locator(".qx-cx[data-cirugia]", { hasText: paciente });

test.describe("tablero del servicio en computadora (1280)", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("Día, Semana y Mes; la página no se desplaza de lado", async ({ page }) => {
    await page.goto(URL);
    const vistas = page.getByRole("group", { name: "Vista del calendario" });
    await expect(vistas.getByRole("button", { name: "Mes" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Semana del 14 al 20 de diciembre" }),
    ).toBeVisible();
    await sinDesplazamientoLateral(page);
    await vistas.getByRole("button", { name: "Mes" }).click();
    await expect(page.getByRole("heading", { name: "Diciembre 2026" })).toBeVisible();
    await expect(page.locator('[data-dia="2026-12-25"]')).toContainText("Navidad");
    await sinDesplazamientoLateral(page);
    await page.locator('[data-dia="2026-12-14"]').click();
    await expect(page.getByRole("heading", { name: "Lunes 14 de diciembre" })).toBeVisible();
    await expect(celda(page, "2026-12-14", "matutino")).toContainText("Rodolfo Canché Pech");
    await sinDesplazamientoLateral(page);
  });

  test("arrastrar de la cola abre la hoja; la duración es obligatoria y queda programada", async ({
    page,
  }) => {
    await page.goto(URL);
    await abrirCola(page);
    const fila = page.locator('[data-fila-cola="p3"]');
    await expect(fila).toContainText("Hilda Chan Tzab");
    const destino = celda(page, "2026-12-16", "vespertino");
    await arrastrarRaton(page, fila, destino, async () => {
      // La copia se ve en la mano y el destino válido se ilumina.
      await expect(page.locator(".qx-copia")).toBeVisible();
      await expect(page.locator(".qx-copia")).toContainText("Hilda Chan Tzab");
      await expect(destino).toHaveAttribute("data-encima", "ok");
    });
    const hoja = page.getByRole("dialog", { name: "Programar" });
    await expect(hoja).toBeVisible();
    await expect(hoja.getByLabel("Hora de inicio")).toHaveValue(String(14 * 60));
    const programar = hoja.getByRole("button", { name: "Programar", exact: true });
    await expect(programar).toBeDisabled();
    await expect(hoja.getByText("Elige la duración")).toBeVisible();
    await hoja
      .getByRole("group", { name: "Tiempo de sala" })
      .getByRole("button", { name: "2 h", exact: true })
      .click();
    await expect(hoja.getByText("Cabe: 14:00 a 16:00, sin encimarse")).toBeVisible();
    await programar.click();
    await expect(hoja).toBeHidden();
    await expect(destino.locator(".qx-cx", { hasText: "Hilda Chan Tzab" })).toBeVisible();
    await expect(page.locator('[data-fila-cola="p3"]')).toHaveCount(0);
    await expect(page.locator("[data-boton-por-programar]")).toContainText("22");
    await abrirCola(page);
    await expect(
      page.getByRole("group", { name: "Cola" }).getByRole("button", { name: /Piso/ }),
    ).toContainText("7");
  });

  test("la hoja no deja programar si se encima", async ({ page }) => {
    await page.goto(URL);
    await abrirCola(page);
    await arrastrarRaton(
      page,
      page.locator('[data-fila-cola="p3"]'),
      celda(page, "2026-12-14", "vespertino"),
    );
    const hoja = page.getByRole("dialog", { name: "Programar" });
    await expect(hoja).toBeVisible();
    await hoja.getByLabel("Hora de inicio").selectOption(String(14 * 60));
    await hoja
      .getByRole("group", { name: "Tiempo de sala" })
      .getByRole("button", { name: "1 h", exact: true })
      .click();
    await expect(hoja.getByText("No se puede: se encima.")).toBeVisible();
    await expect(hoja.getByRole("button", { name: "Programar", exact: true })).toBeDisabled();
  });

  test("festivo: se marca, no bloquea y pide confirmar (cancelar y programar)", async ({
    page,
  }) => {
    await page.goto(URL);
    await page.getByRole("button", { name: "Semana siguiente" }).click();
    await expect(
      page.getByRole("heading", { name: "Semana del 21 al 27 de diciembre" }),
    ).toBeVisible();
    await expect(page.locator('button[data-dia="2026-12-25"]')).toContainText("Festivo");
    const destino = celda(page, "2026-12-25", "matutino");
    await expect(destino).toBeVisible();
    await abrirCola(page);
    await arrastrarRaton(page, page.locator('[data-fila-cola="p3"]'), destino, async () => {
      await expect(destino).toHaveAttribute("data-encima", "ok");
    });
    const hoja = page.getByRole("dialog", { name: "Programar" });
    await expect(hoja).toBeVisible();
    await expect(hoja.getByText(/Es día festivo \(Navidad\)/)).toBeVisible();
    await hoja
      .getByRole("group", { name: "Tiempo de sala" })
      .getByRole("button", { name: "1 h", exact: true })
      .click();
    const programar = hoja.getByRole("button", { name: "Programar", exact: true });
    await programar.click();
    const alerta = page
      .getByRole("alertdialog")
      .or(page.getByRole("dialog", { name: /Es día festivo/ }));
    await expect(
      page.getByText("Es día festivo. ¿Seguro que quieres programar aquí?"),
    ).toBeVisible();
    await alerta.getByRole("button", { name: "Cancelar" }).click();
    await expect(
      page.getByText("Es día festivo. ¿Seguro que quieres programar aquí?"),
    ).toBeHidden();
    await expect(destino).not.toContainText("Hilda Chan Tzab");
    await programar.click();
    await alerta.getByRole("button", { name: "Programar" }).click();
    await expect(hoja).toBeHidden();
    await expect(destino).toContainText("Hilda Chan Tzab");
    // En Mes el festivo se ve marcado y con su barra de ocupación.
    await page
      .getByRole("group", { name: "Vista del calendario" })
      .getByRole("button", { name: "Mes" })
      .click();
    const dia = page.locator('[data-dia="2026-12-25"]');
    await expect(dia).toContainText("Festivo · Navidad");
    await expect(dia.locator(".qx-obar")).toBeVisible();
  });

  test("mover una cirugía es instantáneo, con «Deshacer»", async ({ page }) => {
    await page.goto(URL);
    const gaspar = tarjeta(page, "Gaspar Yam Chan");
    await expect(celda(page, "2026-12-16", "matutino")).toContainText("Gaspar Yam Chan");
    await arrastrarRaton(page, gaspar, celda(page, "2026-12-17", "vespertino"));
    await expect(page.getByRole("dialog", { name: "Programar" })).toHaveCount(0);
    await expect(celda(page, "2026-12-17", "vespertino")).toContainText("Gaspar Yam Chan");
    await expect(celda(page, "2026-12-16", "matutino")).not.toContainText("Gaspar Yam Chan");
    await expect(page.getByText("Movida a Jueves 17 · vespertino · 16:45")).toBeVisible();
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(celda(page, "2026-12-16", "matutino")).toContainText("Gaspar Yam Chan");
    await expect(page.getByText("Regresó a Miércoles 16 · matutino · 08:00")).toBeVisible();
  });

  test("soltar donde no cabe: no se suelta y lo dice", async ({ page }) => {
    await page.goto(URL);
    const destino = celda(page, "2026-12-14", "matutino");
    await arrastrarRaton(page, tarjeta(page, "Gaspar Yam Chan"), destino, async () => {
      await expect(destino).toHaveAttribute("data-encima", "no");
      await expect(page.locator(".qx-copia")).toContainText("No alcanza el tiempo quirúrgico");
    });
    await expect(
      page.getByRole("status").getByText("No alcanza el tiempo quirúrgico para esta cirugía"),
    ).toBeVisible();
    await expect(celda(page, "2026-12-16", "matutino")).toContainText("Gaspar Yam Chan");
    await expect(destino).not.toContainText("Gaspar Yam Chan");
  });

  test("el detalle no se cierra al desplazar; sí con Esc", async ({ page }) => {
    await page.goto(URL);
    await tarjeta(page, "Rodolfo Canché Pech").click();
    const det = page.locator(".qx-pop");
    await expect(det).toBeVisible();
    await expect(det).toContainText(
      "lunes 14 de diciembre, turno matutino, primera hora".replace(/^./, (c) => c.toUpperCase()),
    );
    await page.mouse.move(640, 600);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(200);
    await expect(det).toBeVisible();
    await page
      .locator("[data-desplazable]")
      .first()
      .evaluate((el) => {
        el.scrollLeft = 300;
      });
    await page.waitForTimeout(200);
    await expect(det).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(det).toBeHidden();
  });

  test("detalle del paciente: primeros lugares libres abren la hoja", async ({ page }) => {
    await page.goto(URL);
    await abrirCola(page);
    await page
      .getByRole("group", { name: "Cola" })
      .getByRole("button", { name: /Externa/ })
      .click();
    // El jefe toca al paciente: elige el turno (el cajón se quita); su detalle, desde la guía.
    await page.locator('[data-fila-cola="e3"]').click();
    await expect(page.getByText(/Toca un turno para/)).toBeVisible();
    await page.getByRole("button", { name: "Detalle", exact: true }).click();
    const det = page.locator(".qx-pop");
    await expect(det).toContainText("Silvia Canché Mena");
    await expect(det).toContainText("Valoración preoperatoria");
    await det.locator("[data-lugar]").first().click();
    await expect(page.getByRole("dialog", { name: "Programar" })).toBeVisible();
  });

  test("cola externa: filtros RT y EG y orden por espera", async ({ page }) => {
    await page.goto(URL);
    await abrirCola(page);
    await page
      .getByRole("group", { name: "Cola" })
      .getByRole("button", { name: /Externa/ })
      .click();
    const lista = page.locator('[data-cola-lista="externa"] [data-fila-cola]');
    await expect(lista).toHaveCount(12);
    await page.getByRole("button", { name: /^Riesgo de trabajo/ }).click();
    await expect(lista).toHaveCount(5);
    await page.getByRole("button", { name: /^Riesgo de trabajo/ }).click();
    await page.getByRole("button", { name: /^Espera, / }).click();
    await expect(lista.first()).toContainText("Rogelio Kantún Aké");
  });
});

/** Pulsación larga y arrastre con el dedo (eventos táctiles reales por CDP). */
async function arrastrarDedo(
  cdp: CDPSession,
  page: Page,
  desde: { x: number; y: number },
  hasta: () => Promise<{ x: number; y: number }>,
  paso?: { x: number; y: number },
) {
  const punto = (p: { x: number; y: number }) => [
    { x: Math.round(p.x), y: Math.round(p.y), id: 1 },
  ];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: punto(desde) });
  await page.waitForTimeout(550);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: punto({ x: desde.x + 2, y: desde.y + 3 }),
  });
  await page.waitForTimeout(150);
  if (paso) {
    for (let i = 1; i <= 8; i++)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: punto({
          x: desde.x + ((paso.x - desde.x) * i) / 8,
          y: desde.y + ((paso.y - desde.y) * i) / 8,
        }),
      });
    await page.waitForTimeout(400);
    desde = paso;
  }
  const b = await hasta();
  for (let i = 1; i <= 10; i++)
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: punto({
        x: desde.x + ((b.x - desde.x) * i) / 10,
        y: desde.y + ((b.y - desde.y) * i) / 10,
      }),
    });
  await page.waitForTimeout(100);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test.describe("tablero del servicio en teléfono (390)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("sin Mes, «Por programar» flotando abajo, sin desplazamiento lateral", async ({ page }) => {
    await page.goto(URL);
    const vistas = page.getByRole("group", { name: "Vista del calendario" });
    await expect(vistas.getByRole("button", { name: "Semana" })).toBeVisible();
    await expect(vistas.getByRole("button", { name: "Mes" })).toHaveCount(0);
    // En el teléfono abre en Día (como la maqueta).
    await expect(page.getByRole("heading", { name: "Lunes 14 de diciembre" })).toBeVisible();
    await sinDesplazamientoLateral(page);
    await vistas.getByRole("button", { name: "Semana" }).click();
    await expect(
      page.getByRole("heading", { name: "Semana del 14 al 20 de diciembre" }),
    ).toBeVisible();
    await sinDesplazamientoLateral(page);
    await page.locator(".qy-flotantes [data-boton-por-programar]").click();
    await expect(page.locator('[data-fila-cola="p1"]')).toBeVisible();
    await sinDesplazamientoLateral(page);
  });

  test("con el dedo: mover una cirugía con pulsación larga", async ({ page }) => {
    await page.goto(URL);
    // El lunes en Día (lo que abre el teléfono): del nocturno al vespertino del mismo día.
    await expect(page.getByRole("heading", { name: "Lunes 14 de diciembre" })).toBeVisible();
    const destino = celda(page, "2026-12-14", "vespertino");
    await expect(destino).toBeVisible();
    const cdp = await page.context().newCDPSession(page);
    const ramiro = tarjeta(page, "Ramiro Chablé Uc");
    await ramiro.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await arrastrarDedo(cdp, page, await centro(ramiro), async () => {
      await expect(page.locator(".qx-copia")).toBeVisible();
      const h = destino.locator("[data-hueco]").first();
      await h.evaluate((el) => el.scrollIntoView({ block: "center" }));
      return centro(h);
    });
    await expect(destino).toContainText("Ramiro Chablé Uc");
    await expect(page.getByText(/Movida a Lunes 14/)).toBeVisible();
    await sinDesplazamientoLateral(page);
  });

  test("con el dedo: de la cola al tablero y la hoja de programar", async ({ page }) => {
    await page.goto(URL);
    await expect(page.getByRole("heading", { name: "Lunes 14 de diciembre" })).toBeVisible();
    const d = celda(page, "2026-12-14", "vespertino").locator("[data-hueco]").first();
    await d.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.locator(".qy-flotantes [data-boton-por-programar]").click();
    await page.waitForTimeout(450);
    const fila = page.locator('[data-fila-cola="p3"]');
    await expect(fila).toBeVisible();
    const cdp = await page.context().newCDPSession(page);
    // Se sube el dedo fuera de la hoja (se quita sola) y se lleva al vespertino.
    const hojaCola = (await page.locator("[data-cajon]").boundingBox())!;
    await arrastrarDedo(cdp, page, await centro(fila), async () => centro(d), {
      x: hojaCola.x + hojaCola.width / 2,
      y: hojaCola.y - 24,
    });
    const hoja = page.getByRole("dialog", { name: "Programar" });
    await expect(hoja).toBeVisible();
    await hoja
      .getByRole("group", { name: "Tiempo de sala" })
      .getByRole("button", { name: "1 h", exact: true })
      .click();
    await hoja.getByRole("button", { name: "Programar", exact: true }).click();
    await expect(celda(page, "2026-12-14", "vespertino")).toContainText("Hilda Chan Tzab");
  });
});
