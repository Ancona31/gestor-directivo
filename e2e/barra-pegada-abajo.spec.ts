import { existsSync } from "node:fs";
import { devices, expect, test, webkit, type Browser, type Page } from "@playwright/test";
import { crearEnlacePersona, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { sembrarCensoIngreso } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";
import { esperarHidratacion } from "./apoyo/reposo";

/**
 * b1 (6 dic): la barra de pestañas «se queda pegada en medio de la pantalla» (iPhone, app
 * instalada, tras girar). Invariantes, en Chromium y WebKit:
 *  1. En cada tamaño (teléfono, iPad mini, ventana reducida), al inicio, a media página, al fondo,
 *     tras encoger y restaurar el alto, tras girar varias veces a media página, tras abrir y cerrar
 *     una ficha y tras ir y volver por las pestañas: el borde inferior de la barra está en el fondo
 *     del viewport, y al fondo de la página no tapa el último elemento del contenido.
 *  2. Guarda: ningún elemento `position: fixed` de la app vive bajo un ancestro que lo vuelva
 *     relativo a él (transform, scale, filter, backdrop-filter, contain, will-change…), en reposo
 *     y tras abrir y cerrar una ficha (sin transform residual en la escena).
 *  3. El ancla de la app instalada (AnclaViewport): con el viewport de diseño desfasado del visible
 *     (como lo deja WebKit al girar), los fijos de abajo vuelven al fondo visible; al corregirse,
 *     la compensación se quita sola.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);

const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";
const NAV = 'nav[aria-label="Secciones"][data-fijo-abajo]';

async function navegadorDe(nombre: "webkit" | "chromium", browser: Browser) {
  return nombre === "webkit"
    ? webkit.launch({ executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined })
    : browser;
}

/** Barra visible: borde inferior respecto al fondo del viewport y borde superior de la píldora. */
async function barra(page: Page) {
  return page.evaluate((sel) => {
    const n = [...document.querySelectorAll<HTMLElement>(sel)].find(
      (e) => e.getClientRects().length > 0,
    );
    if (!n) return null;
    const r = n.getBoundingClientRect();
    const pildora = n.querySelector("ul")!.getBoundingClientRect();
    return {
      hueco: Math.round(window.innerHeight - r.bottom),
      arribaPildora: pildora.top,
    };
  }, NAV);
}

/**
 * El fondo del contenido de la pantalla visible: el de sus hijos directos en el flujo (sin la marca
 * de autoría, que va en el relleno reservado). Lo plegado no cuenta: se mide la caja del bloque.
 */
async function fondoDelContenido(page: Page) {
  return page.evaluate(() => {
    const escena = [...document.querySelectorAll<HTMLElement>("[data-escena]")].find(
      (e) => e.getClientRects().length > 0,
    );
    let fondo = -Infinity;
    let quien = "";
    for (const el of escena?.children ?? []) {
      if (el.hasAttribute("data-marca-autoria")) continue;
      if (getComputedStyle(el).position === "fixed") continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > fondo) {
        fondo = r.bottom;
        quien = `${el.tagName}.${el.className.toString().slice(0, 60)}`;
      }
    }
    return { fondo, quien };
  });
}

async function pegada(page: Page, cuando: string) {
  await page.waitForTimeout(250);
  const b = await barra(page);
  expect(b, `${cuando}: la barra se ve`).not.toBeNull();
  expect(b!.hueco, `${cuando}: la barra está en el fondo del viewport`).toBe(0);
}

/**
 * La pantalla visible terminó de llegar: su escena ya no tiene marcadores de carga (Esqueleto, con
 * su brillo). El título de la pantalla sale desde el esqueleto (CargandoPiso lo pinta), así que
 * verlo no basta: medir «el fondo» con el esqueleto todavía puesto medía una página que luego
 * crecía (o1: la falla de «censo» y «de regreso» en WebKit con carga).
 */
async function contenidoCompleto(page: Page, cuando: string) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const escena = [...document.querySelectorAll<HTMLElement>("[data-escena]")].find(
            (e) => e.getClientRects().length > 0,
          );
          if (!escena) return -1;
          return [...escena.querySelectorAll(".animate-brillo")].filter(
            (e) => e.getClientRects().length > 0,
          ).length;
        }),
      { message: `${cuando}: la pantalla terminó de cargar`, timeout: 20_000 },
    )
    .toBe(0);
}

/**
 * La escena quedó quieta: sin transform (ni el de la ficha que la empuja), sin data-moviendo y
 * sin animaciones del resorte en curso. Es la condición que antes se esperaba con 700 ms fijos: en
 * WebKit con carga, la animación de regreso puede arrancar tarde (y mientras tanto pinta su primer
 * cuadro, la escena aún empujada).
 */
async function escenaQuieta(page: Page, cuando: string) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const escena = [...document.querySelectorAll<HTMLElement>("[data-escena]")].find(
            (e) => e.getClientRects().length > 0,
          );
          const vivas = document
            .getAnimations()
            .filter(
              (a) =>
                a.playState !== "finished" &&
                a.playState !== "idle" &&
                !(typeof CSSAnimation !== "undefined" && a instanceof CSSAnimation) &&
                !(typeof CSSTransition !== "undefined" && a instanceof CSSTransition),
            ).length;
          return {
            transform: escena ? getComputedStyle(escena).transform : "sin escena",
            moviendo: document.querySelectorAll("[data-moviendo]").length,
            vivas,
          };
        }),
      { message: `${cuando}: la escena quedó quieta`, timeout: 15_000 },
    )
    .toEqual({ transform: "none", moviendo: 0, vivas: 0 });
}

/** Con la ficha encima: la escena empujada y el resorte ya en reposo. */
async function escenaEmpujada(page: Page, cuando: string) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const escena = [...document.querySelectorAll<HTMLElement>("[data-escena]")].find(
            (e) => e.getClientRects().length > 0,
          );
          const t = escena ? getComputedStyle(escena).transform : "none";
          const vivas = document
            .getAnimations()
            .filter(
              (a) =>
                a.playState !== "finished" &&
                a.playState !== "idle" &&
                !(typeof CSSAnimation !== "undefined" && a instanceof CSSAnimation) &&
                !(typeof CSSTransition !== "undefined" && a instanceof CSSTransition),
            ).length;
          return t !== "none" && vivas === 0 && !document.querySelector("[data-moviendo]");
        }),
      { message: `${cuando}: la ficha terminó de entrar y empujó la escena`, timeout: 15_000 },
    )
    .toBe(true);
}

async function alFondoSinTapar(page: Page, cuando: string) {
  await contenidoCompleto(page, cuando);
  // Al llegar a una pantalla, la navegación puede devolver el scroll arriba un momento después:
  // se insiste hasta estar de verdad al fondo.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          scrollTo(0, document.documentElement.scrollHeight);
          return document.documentElement.scrollHeight - (scrollY + innerHeight);
        }),
      { message: `${cuando}: llega al fondo de la página` },
    )
    .toBeLessThanOrEqual(1);
  await pegada(page, `${cuando} (fondo)`);
  const b = await barra(page);
  const { fondo, quien } = await fondoDelContenido(page);
  expect(
    fondo,
    `${cuando}: el último elemento (${quien}) queda arriba de la barra`,
  ).toBeLessThanOrEqual(b!.arribaPildora + 0.5);
}

/** Guarda: fijos bajo un ancestro que crea bloque contenedor (o con transform residual). */
async function fijosAtrapados(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const crea = (cs: CSSStyleDeclaration) => {
      const c = cs as CSSStyleDeclaration & Record<string, string>;
      const valores: [string, string][] = [
        ["transform", cs.transform],
        ["scale", cs.scale],
        ["translate", cs.translate],
        ["rotate", cs.rotate],
        ["filter", cs.filter],
        ["backdrop-filter", cs.backdropFilter || c.webkitBackdropFilter],
        ["perspective", cs.perspective],
        ["contain", cs.contain],
        ["will-change", cs.willChange],
        ["container-type", cs.containerType],
      ];
      return valores
        .filter(([p, v]) => {
          if (!v || ["none", "normal", "auto", ""].includes(v)) return false;
          if (p === "contain") return /paint|layout|strict|content/.test(v);
          if (p === "will-change") return /transform|filter|perspective|scale|translate/.test(v);
          if (p === "container-type") return false;
          return true;
        })
        .map(([p, v]) => `${p}: ${v}`);
    };
    const malos: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      if (el.getClientRects().length === 0) continue;
      if (getComputedStyle(el).position !== "fixed") continue;
      for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        // Dentro de un <dialog> modal (capa superior) lo fijo es del diálogo, a propósito.
        if (a.tagName === "DIALOG") break;
        const p = crea(getComputedStyle(a));
        if (p.length) {
          const quien = el.getAttribute("aria-label") ?? el.className.toString().slice(0, 60);
          malos.push(
            `${el.tagName} «${quien}» bajo ${a.tagName}.${a.className.toString().slice(0, 40)} (${p.join(", ")})`,
          );
          break;
        }
      }
    }
    return malos;
  });
}

const TAMANOS = [
  { w: 390, h: 844, telefono: true },
  { w: 744, h: 1133, telefono: false },
  { w: 507, h: 1100, telefono: false },
  { w: 767, h: 1024, telefono: false },
] as const;

for (const motor of ["chromium", "webkit"] as const) {
  test(`la barra queda pegada al fondo y no tapa nada (${motor})`, async ({ browser }) => {
    const s = await sembrarCensoIngreso();
    for (const [i, cama] of ["201", "202", "203", "204", "205", "206"].entries())
      await pacienteEn(s, { nombre: `Paciente Prueba Barra ${i} ${s.sufijo}`, cama });
    const enlace = await crearEnlacePersona(s.servicioId, s.residente);
    const navegador = await navegadorDe(motor, browser);
    try {
      for (const { w, h, telefono } of TAMANOS) {
        const t = `${motor} ${w}×${h}`;
        const ctx = await navegador.newContext({
          ...(motor === "webkit" && telefono ? devices["iPhone 15"] : {}),
          viewport: { width: w, height: h },
          colorScheme: "dark",
          extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        });
        const page = await ctx.newPage();
        await page.goto(`/e/${enlace}`);
        await expect(page).toHaveURL(/\/(hoy|inicio)$/);
        await page.waitForLoadState("networkidle");
        await page.goto("/hoy");
        await page.waitForLoadState("networkidle");
        // El contenido llega por partes: se espera a que la página ya sea más larga que la pantalla.
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollHeight), {
            message: `${t}: la página es más larga que la pantalla`,
            timeout: 20_000,
          })
          .toBeGreaterThan(h);

        await pegada(page, `${t} inicio`);
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2));
        await pegada(page, `${t} medio`);
        await alFondoSinTapar(page, t);
        expect(await fijosAtrapados(page), `${t}: fijos atrapados en reposo`).toEqual([]);
        // La guarda sí ve el patrón: un transform en un ancestro de la barra la atrapa.
        await page.evaluate(() => {
          document.querySelector<HTMLElement>(".lienzo-ambiente")!.style.transform =
            "translateZ(0)";
        });
        expect((await fijosAtrapados(page)).join("\n")).toContain("Secciones");
        await page.evaluate(() => {
          document.querySelector<HTMLElement>(".lienzo-ambiente")!.style.transform = "";
        });

        // Alto que cambia (barra del navegador, Split View, teclado): encoge y restaura.
        await page.setViewportSize({ width: w, height: Math.round(h * 0.7) });
        await pegada(page, `${t} encogida`);
        await alFondoSinTapar(page, `${t} encogida`);
        await page.setViewportSize({ width: w, height: h });
        await pegada(page, `${t} restaurada`);

        // Giros a media página (vertical → horizontal → vertical), tres veces.
        for (let g = 1; g <= 3; g++) {
          await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 3));
          await page.setViewportSize({ width: h, height: w });
          await page.waitForTimeout(250);
          await page.setViewportSize({ width: w, height: h });
          await pegada(page, `${t} giro ${g}`);
          await page.evaluate(() => scrollBy(0, 200));
          await pegada(page, `${t} giro ${g} y desplazar`);
        }
        await alFondoSinTapar(page, `${t} tras girar`);

        // Ficha abierta y cerrada: sin transform residual que atrape a los fijos.
        await page.evaluate(() => scrollTo(0, 0));
        const buscar = page.getByPlaceholder(/Buscar paciente/);
        await esperarHidratacion(buscar);
        await buscar.fill(`Barra 3 ${s.sufijo}`);
        await page
          .locator("[data-resultados-busqueda]")
          .getByRole("button", { name: new RegExp(`Barra 3 ${s.sufijo}`) })
          .click();
        // Teléfono: pantalla empujada (mueve la escena con transform); más ancho: inspector.
        const ficha = page
          .locator('[role="region"], [role="complementary"]')
          .filter({ hasText: `Paciente Prueba Barra 3 ${s.sufijo}` })
          .filter({ visible: true })
          .first();
        await expect(ficha).toBeVisible();
        // Con la escena empujada (transform), ningún fijo de la app puede vivir dentro de ella: se
        // movería y encogería con la lista (o1: el aviso «Sin conexión en vivo» de l1 vivía ahí).
        await escenaEmpujada(page, `${t} ficha abierta`);
        expect(await fijosAtrapados(page), `${t}: fijos atrapados con la ficha abierta`).toEqual(
          [],
        );
        await page.keyboard.press("Escape");
        await expect(ficha).toBeHidden();
        await escenaQuieta(page, `${t} ficha cerrada`);
        await pegada(page, `${t} ficha cerrada`);
        expect(await fijosAtrapados(page), `${t}: fijos atrapados tras la ficha`).toEqual([]);
        await alFondoSinTapar(page, `${t} ficha cerrada`);

        // Ir y volver por las pestañas.
        await page.locator(`${NAV}:visible a`, { hasText: "Censo" }).click();
        await expect(page).toHaveURL(/\/censo$/);
        await page.waitForLoadState("networkidle");
        // La transición de vista termina (y Next sube el scroll de la pantalla nueva) antes de medir.
        await expect(page.getByRole("heading", { name: "Censo", level: 1 }).first()).toBeVisible();
        await page.waitForFunction(
          () => !(document as { activeViewTransition?: unknown }).activeViewTransition,
        );
        await page.waitForTimeout(500);
        await alFondoSinTapar(page, `${t} censo`);
        expect(await fijosAtrapados(page), `${t}: fijos atrapados en el censo`).toEqual([]);
        await page.locator(`${NAV}:visible a`, { hasText: "Resumen" }).click();
        await expect(page).toHaveURL(/\/hoy$/);
        await page.waitForLoadState("networkidle");
        // La transición de vista termina (y Next sube el scroll de la pantalla nueva) antes de medir.
        await expect(
          page.getByRole("heading", { name: "Resumen de piso", level: 1 }).first(),
        ).toBeVisible();
        await page.waitForFunction(
          () => !(document as { activeViewTransition?: unknown }).activeViewTransition,
        );
        await page.waitForTimeout(500);
        await alFondoSinTapar(page, `${t} de regreso`);
        await ctx.close();
      }
    } finally {
      if (navegador !== browser) await navegador.close();
    }
  });
}

test("app instalada: con el viewport de diseño desfasado, el ancla devuelve la barra al fondo visible (webkit)", async ({
  browser,
}) => {
  const s = await sembrarCensoIngreso();
  for (const [i, cama] of ["201", "202", "203", "204"].entries())
    await pacienteEn(s, { nombre: `Paciente Prueba Ancla ${i} ${s.sufijo}`, cama });
  const navegador = await navegadorDe("webkit", browser);
  try {
    const ctx = await navegador.newContext({
      ...devices["iPhone 15"],
      viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    // La app instalada (navigator.standalone) y un alto visible que la prueba puede desfasar del
    // viewport de diseño, como lo deja WebKit tras girar.
    await ctx.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "standalone", { get: () => true });
      const original = Object.getOwnPropertyDescriptor(VisualViewport.prototype, "height")!;
      Object.defineProperty(VisualViewport.prototype, "height", {
        get() {
          const falso = (window as unknown as { __altoVisible?: number }).__altoVisible;
          return falso ?? original.get!.call(this);
        },
      });
    });
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    await page.goto("/hoy");
    await page.waitForLoadState("networkidle");
    await pegada(page, "sin desfase");
    const meta = () =>
      page.evaluate(() => document.querySelector('meta[name="viewport"]')!.getAttribute("content"));
    const metaAntes = await meta();

    // Lo visible acaba 300 px antes que el viewport de diseño: la barra quedaría fuera de la vista.
    await page.evaluate(() => {
      (window as unknown as { __altoVisible?: number }).__altoVisible = innerHeight - 300;
      dispatchEvent(new Event("resize"));
    });
    await expect(page.locator("html")).toHaveAttribute("data-viewport-desfasado", "-300");
    expect(await meta(), "primero pide a WebKit que recalcule el viewport").not.toBe(metaAntes);
    await expect
      .poll(async () => (await barra(page))!.hueco, { message: "la barra sube al fondo visible" })
      .toBe(300);
    // Desplazar no la despega del fondo visible.
    await page.evaluate(() => scrollBy(0, 300));
    await page.waitForTimeout(200);
    expect((await barra(page))!.hueco).toBe(300);

    // WebKit se corrige: la compensación se quita sola.
    await page.evaluate(() => {
      delete (window as unknown as { __altoVisible?: number }).__altoVisible;
      dispatchEvent(new Event("resize"));
    });
    await expect(page.locator("html")).not.toHaveAttribute("data-viewport-desfasado");
    await pegada(page, "corregido");
    await ctx.close();
  } finally {
    if (navegador !== browser) await navegador.close();
  }
});

test("fuera de la app instalada el ancla no toca nada (chromium)", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  await page.goto("/hoy");
  await page.waitForLoadState("networkidle");
  const metaAntes = await page.evaluate(() =>
    document.querySelector('meta[name="viewport"]')!.getAttribute("content"),
  );
  await page.setViewportSize({ width: 844, height: 390 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  expect(
    await page.evaluate(() =>
      document.querySelector('meta[name="viewport"]')!.getAttribute("content"),
    ),
  ).toBe(metaAntes);
  await expect(page.locator("html")).not.toHaveAttribute("data-viewport-desfasado");
  await pegada(page, "chromium sin ancla");
});
