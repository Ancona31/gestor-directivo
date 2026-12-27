import { devices, expect, test, type Page } from "@playwright/test";
import { crearEnlacePersona, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { entrarJefe, sembrarMiServicio, type Escenario } from "./apoyo/mi-servicio-bloques";
import { cuadros, ponerMedidor, quieta } from "./apoyo/medidor-barras";
import { quitarSesion } from "./apoyo/sesion";

// La barra de módulos (Piso · Quirófano · …) no se mueve nunca (Ángel, 24 dic: «se mueve cuando debería
// estar fija en algunas pantallas o cuando se cambia de rotación en el teléfono»): hay una sola, en el
// layout. Se mide cuadro a cuadro al bajar, girar, cambiar de pantalla y volver, con red lenta y con el
// teclado abierto. Contra el Supabase local, con datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Las pantallas del jefe; las que en el teléfono llevan «‹ volver» en lugar de la píldora. */
const PANTALLAS = (e: Escenario) => [
  { ruta: "/jefatura" },
  { ruta: "/hoy" },
  { ruta: "/censo" },
  { ruta: "/quirofano" },
  { ruta: "/quirofano/colegiada" },
  { ruta: "/quirofano/solicitudes" },
  { ruta: "/quirofano/mas" },
  { ruta: "/configuracion" },
  { ruta: "/pendientes", volver: true },
  { ruta: `/censo/${e.piso}`, volver: true },
];

const PILDORA = "[data-pildora-bloque]";
/** El único lugar de la píldora: 16 px a la izquierda, centrada a 30 px de arriba. */
const LUGAR = [16, 12, 50, 36];

const lista = (page: Page) =>
  expect(
    page.locator("[data-escena]:visible .animate-pulse, [aria-busy=true]:visible"),
  ).toHaveCount(0, { timeout: 20_000 });

/** Donde iría la píldora, lo que se toca es «‹ volver» (en la ficha, que va encima de todo, el suyo). */
async function soloVolver(page: Page, ruta: string) {
  await expect
    .poll(
      () =>
        page
          .evaluate(() =>
            (document.elementFromPoint(41, 30)?.closest("a, button")?.textContent ?? "").trim(),
          )
          // La ficha abre en /censo: mientras el navegador va para allá, no hay qué leer.
          .catch(() => null),
      { message: ruta, timeout: 15_000 },
    )
    .toBe(ruta === "/pendientes" ? "Resumen" : "Censo");
}

async function redLenta(page: Page, latencia: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: latencia,
    downloadThroughput: latencia ? 200_000 : -1,
    uploadThroughput: latencia ? 100_000 : -1,
  });
}

/** Baja hasta el fondo y regresa, sin prisa, para que se vean los cuadros de en medio. */
async function bajarYSubir(page: Page) {
  for (const y of [40, 160, 600, 5_000, 0]) {
    await page.evaluate((v) => window.scrollTo(0, v), y);
    await page.waitForTimeout(80);
  }
}

test.describe("teléfono", () => {
  const { userAgent, isMobile, hasTouch } = devices["iPhone 15"];
  test.use({ userAgent, isMobile, hasTouch, viewport: { width: 390, height: 844 } });

  test("jefe: al bajar y al girar, siempre en el mismo lugar en las diez pantallas", async ({
    page,
  }) => {
    const e = await sembrarMiServicio();
    await ponerMedidor(page);
    await entrarJefe(page, e.j);
    const superiores: number[][] = [];
    for (const { ruta, volver } of PANTALLAS(e)) {
      await page.goto(ruta);
      await lista(page);
      if (volver) await soloVolver(page, ruta);
      else await expect(page.locator(PILDORA)).toBeVisible();
      await cuadros(page);
      await bajarYSubir(page);
      if (!volver) {
        const caja = quieta(await cuadros(page), "pildora", `${ruta} al bajar`).get(390)!;
        for (const [i, v] of LUGAR.entries())
          expect(Math.abs(caja[i] - v), `${ruta}: ${caja}`).toBeLessThanOrEqual(0.5);
      }
      // Girar a media página, dos veces: acostado va la barra de arriba y la lateral.
      await page.evaluate(() => window.scrollTo(0, 200));
      for (let i = 0; i < 2; i++) {
        await page.setViewportSize({ width: 844, height: 390 });
        await page.waitForTimeout(500);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(400);
      }
      const giro = await cuadros(page);
      const acostado = giro.filter((c) => c.ancho === 844);
      superiores.push(quieta(acostado, "superior", `${ruta} al girar`).get(844)!);
      quieta(acostado, "lateral", `${ruta} al girar`);
      if (!volver)
        quieta(
          giro.filter((c) => c.ancho === 390),
          "pildora",
          `${ruta} al girar`,
        );
    }
    // Y la de arriba, en el mismo lugar en todas.
    for (const s of superiores) expect(s).toEqual(superiores[0]);
  });

  test("jefe: al cambiar de pantalla y volver, con red lenta, ni se va ni se mueve", async ({
    page,
  }) => {
    const e = await sembrarMiServicio();
    await ponerMedidor(page);
    await entrarJefe(page, e.j);
    await expect(page.locator(PILDORA)).toBeVisible();
    await redLenta(page, 300);
    await cuadros(page);
    const modulo = async (nombre: string, url: RegExp) => {
      await page.locator(PILDORA).click();
      await page.getByRole("menuitem", { name: nombre }).click();
      await expect(page).toHaveURL(url, { timeout: 30_000 });
      await page.waitForTimeout(700);
    };
    const pestana = async (nombre: string, url: RegExp) => {
      await page
        .getByRole("navigation", { name: "Secciones" })
        .getByRole("link", { name: nombre, exact: true })
        .click();
      await expect(page).toHaveURL(url, { timeout: 30_000 });
      await page.waitForTimeout(700);
    };
    await modulo("Quirófano", /\/quirofano$/);
    await pestana("Colegiada", /\/quirofano\/colegiada/);
    await pestana("Solicitudes", /\/quirofano\/solicitudes$/);
    await pestana("Más", /\/quirofano\/mas$/);
    await modulo("Piso", /\/hoy$/);
    await pestana("Censo", /\/censo$/);
    await modulo("Configuración", /\/configuracion$/);
    await modulo("Inicio", /\/jefatura$/);
    for (let i = 0; i < 5; i++) {
      await page.goBack();
      await page.waitForTimeout(700);
    }
    const caja = quieta(await cuadros(page), "pildora", "recorrido").get(390)!;
    for (const [i, v] of LUGAR.entries()) expect(Math.abs(caja[i] - v)).toBeLessThanOrEqual(0.5);
  });

  test("con el teclado abierto (ventana encogida) no se mueve", async ({ page }) => {
    const e = await sembrarMiServicio();
    await ponerMedidor(page);
    await entrarJefe(page, e.j);
    await page.goto("/censo");
    await lista(page);
    await cuadros(page);
    await page.getByRole("searchbox").first().tap();
    await page.setViewportSize({ width: 390, height: 480 });
    await page.waitForTimeout(300);
    await page.keyboard.type("Ana");
    await bajarYSubir(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    quieta(await cuadros(page), "pildora", "teclado");
  });

  test("médico y residente: en Quirófano, en el mismo lugar que el jefe; en Piso no hay", async ({
    page,
  }) => {
    const e = await sembrarMiServicio();
    await ponerMedidor(page);
    for (const nombre of [e.j.medicos[0], e.j.residente]) {
      await quitarSesion(page);
      await page.goto(`/e/${await crearEnlacePersona(e.servicioId, nombre)}`);
      await expect(page).toHaveURL(/\/hoy$/);
      await lista(page);
      await expect(page.locator(PILDORA)).toHaveCount(0);
      for (const ruta of ["/quirofano", "/quirofano/mas"]) {
        await page.goto(ruta);
        await lista(page);
        await expect(page.locator(PILDORA)).toBeVisible();
        await cuadros(page);
        await bajarYSubir(page);
        const caja = quieta(await cuadros(page), "pildora", `${nombre} ${ruta}`).get(390)!;
        for (const [i, v] of LUGAR.entries())
          expect(Math.abs(caja[i] - v)).toBeLessThanOrEqual(0.5);
      }
      await page.locator(PILDORA).click();
      await expect(page.getByRole("menuitem")).toHaveText(["Piso", "Quirófano", "Administrativo"]);
      await page.getByRole("menuitem", { name: "Piso" }).click();
      await expect(page).toHaveURL(/\/hoy$/);
      await expect(page.locator(PILDORA)).toHaveCount(0);
    }
  });
});

test.describe("teléfono de 320 px", () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 640 } });

  test("no tapa ningún botón, ni «‹ volver», ni el título", async ({ page }) => {
    const e = await sembrarMiServicio();
    await entrarJefe(page, e.j);
    for (const { ruta, volver } of PANTALLAS(e)) {
      await page.goto(ruta);
      await lista(page);
      if (volver) {
        await soloVolver(page, ruta);
        continue;
      }
      await expect(page.locator(PILDORA)).toBeVisible();
      const encima = await page.evaluate((sel) => {
        const p = document.querySelector<HTMLElement>(sel)!;
        const a = p.getBoundingClientRect();
        // Con su área de toque: 4 px más por lado.
        const zona = { x0: a.left - 4, x1: a.right + 4, y0: a.top - 4, y1: a.bottom + 4 };
        const cosas = document.querySelectorAll<HTMLElement>(
          "a, button, input, select, h1, h2, [role=button], [role=radio], [role=tab]",
        );
        return [...cosas]
          .filter((c) => c !== p && !p.contains(c) && !c.closest(".sr-only"))
          .filter((c) => c.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
          .filter((c) => {
            const r = c.getBoundingClientRect();
            return (
              r.width > 2 &&
              r.height > 2 &&
              r.left < zona.x1 - 0.5 &&
              r.right > zona.x0 + 0.5 &&
              r.top < zona.y1 - 0.5 &&
              r.bottom > zona.y0 + 0.5
            );
          })
          .map((c) => `${c.tagName} «${(c.getAttribute("aria-label") ?? c.textContent)?.trim()}»`);
      }, PILDORA);
      expect(encima, ruta).toEqual([]);
      // Y se puede tocar: nada queda sobre ella.
      const libre = await page.evaluate((sel) => {
        const p = document.querySelector<HTMLElement>(sel)!;
        const r = p.getBoundingClientRect();
        return [
          [r.left - 2, r.top - 2],
          [r.left + r.width / 2, r.top + r.height / 2],
          [r.right + 2, r.bottom + 2],
        ].every(([x, y]) => p.contains(document.elementFromPoint(x, y)));
      }, PILDORA);
      expect(libre, `${ruta}: se toca en sus 44 px`).toBe(true);
    }
  });
});

test.describe("computadora", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("jefe: la de arriba y la lateral, quietas en todo el recorrido, con red lenta", async ({
    page,
  }) => {
    const e = await sembrarMiServicio();
    await ponerMedidor(page);
    await entrarJefe(page, e.j);
    await expect(page.locator("[data-barra-superior]")).toBeVisible();
    await redLenta(page, 300);
    await cuadros(page);
    const lateral = page.getByRole("navigation", { name: "Secciones" });
    const ir = async (nombre: string | RegExp, url: RegExp, arriba = false) => {
      const donde = arriba ? page.locator("[data-barra-superior]") : lateral;
      await donde.getByRole("link", { name: nombre, exact: true }).click();
      await expect(page).toHaveURL(url, { timeout: 30_000 });
      await page.waitForTimeout(700);
      await page.evaluate(() => window.scrollTo(0, 300));
    };
    await ir("Resumen de piso", /\/hoy$/);
    await ir("Censo", /\/censo$/);
    await ir("Pendientes", /\/pendientes$/);
    await ir("Quirófano", /\/quirofano$/, true);
    await ir("Colegiada", /\/quirofano\/colegiada/);
    await ir("Solicitudes", /\/quirofano\/solicitudes$/);
    await ir(/^Configuración/, /\/configuracion$/);
    await ir(/^Volver a/, /\/quirofano\/solicitudes$/);
    await ir("Inicio", /\/jefatura$/, true);
    for (let i = 0; i < 6; i++) {
      await page.goBack();
      await page.waitForTimeout(600);
    }
    const medidos = await cuadros(page);
    quieta(medidos, "superior", "recorrido");
    quieta(medidos, "lateral", "recorrido");
  });

  test("médico y residente: la lateral, quieta al cambiar de pantalla; sin barra de arriba", async ({
    page,
  }) => {
    const e = await sembrarMiServicio();
    await ponerMedidor(page);
    for (const nombre of [e.j.medicos[0], e.j.residente]) {
      await quitarSesion(page);
      await page.goto(`/e/${await crearEnlacePersona(e.servicioId, nombre)}`);
      const lateral = page.getByRole("navigation", { name: "Secciones" });
      await expect(lateral).toBeVisible();
      await cuadros(page);
      for (const [n, url] of [
        ["Censo", /\/censo$/],
        ["Mi servicio", /\/quirofano$/],
        ["Pendientes", /\/pendientes$/],
        ["Resumen de piso", /\/hoy$/],
      ] as const) {
        await lateral.getByRole("link", { name: n, exact: true }).click();
        await expect(page).toHaveURL(url);
        await page.waitForTimeout(500);
      }
      const medidos = await cuadros(page);
      quieta(medidos, "lateral", nombre);
      expect(medidos.filter((c) => c.cajas.superior || c.cajas.pildora)).toEqual([]);
    }
  });

  test("al cambiar de persona, ni un cuadro con el nombre ni el rol de la anterior", async ({
    page,
  }) => {
    const e = await sembrarMiServicio();
    await ponerMedidor(page);
    await entrarJefe(page, e.j);
    const lateral = page.getByRole("navigation", { name: "Secciones" });
    await expect(lateral).toContainText(e.j.jefe);
    const enlace = await crearEnlacePersona(e.servicioId, e.j.residente);
    await quitarSesion(page);
    await page.goto(`/e/${enlace}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await expect(lateral).toContainText(e.j.residente);
    // Y al ir hacia atrás, a lo que el navegador recuerde de la persona anterior.
    const vistos = await cuadros(page);
    await page.goto("/quirofano");
    await expect(lateral).toContainText(e.j.residente);
    vistos.push(...(await cuadros(page)));
    for (let i = 0; i < 2; i++) {
      await page.goBack().catch(() => null);
      await page.waitForTimeout(1_000);
      vistos.push(...(await cuadros(page)));
    }
    const rastro = vistos.filter(
      (c) =>
        c.texto.includes(e.j.jefe) ||
        c.texto.includes("Jefe de servicio") ||
        c.texto.includes("Jefatura") ||
        c.cajas.superior,
    );
    expect(rastro).toEqual([]);
  });

  test("no aparecen en lo que ocupa toda la pantalla", async ({ page }) => {
    const e = await sembrarMiServicio();
    await ponerMedidor(page);
    await entrarJefe(page, e.j);
    for (const ruta of ["/censo/ingresar", "/hoy/entrega", "/tema"]) {
      await page.goto(ruta);
      await page.waitForTimeout(1_200);
      const vistos = (await cuadros(page)).filter((c) => c.ruta === ruta);
      expect(
        vistos.filter((c) => Object.keys(c.cajas).length > 0),
        ruta,
      ).toEqual([]);
    }
  });
});
