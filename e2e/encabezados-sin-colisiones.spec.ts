import { expect, test, type Page } from "@playwright/test";
import { relojEnVentanaEntrega } from "./apoyo/entrega";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Encabezados sin colisiones (16 dic, iPad del jefe como app instalada): el título de cada pantalla
// va en su propio renglón (el buscador, los botones y los filtros, en el de abajo) y nada se le
// encima a ningún ancho, con la barra lateral abierta o plegada. Y nada de lo fijo o pegado de
// arriba (barra de bloques, encabezados, avisos) cae bajo la franja que pinta iPadOS (hora, fecha y
// nombre de la app): aquí, los primeros 40 px. Datos ficticios contra el Supabase local.
test.skip(!haySupabase, motivoSinSupabase);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const IPAD =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const FRANJA = 40;

const PANTALLAS = [
  "/hoy",
  "/censo",
  "/hoy/pase",
  "/pendientes",
  "/hoy/entrega",
  "/jefatura",
  "/quirofano",
] as const;

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

/** Como la app instalada en un iPad: navigator.standalone y pantalla táctil (guion del <head>). */
async function comoIpadInstalado(page: Page, barra: "abierta" | "plegada") {
  await page.addInitScript((estado) => {
    Object.defineProperty(Navigator.prototype, "standalone", { get: () => true });
    Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => 5 });
    try {
      localStorage.setItem("gd_barra_angosta", estado);
      localStorage.setItem("gd_barra_amplia", estado);
    } catch {
      // Sin almacenamiento: queda lo de fábrica.
    }
  }, barra);
}

/**
 * Lo que falle en el encabezado: el h1 cruzado con un buscador, botón o enlace (fuera de la barra
 * lateral), o algo interactivo fijo o pegado de arriba dentro de la franja del sistema.
 */
async function fallasDelEncabezado(page: Page): Promise<string[]> {
  return page.evaluate((franja) => {
    const fallas: string[] = [];
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const e = getComputedStyle(el);
      return (
        r.width > 1 &&
        r.height > 1 &&
        e.visibility !== "hidden" &&
        e.display !== "none" &&
        !el.closest("[aria-hidden='true'], .sr-only")
      );
    };
    const nombre = (el: Element) =>
      (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40);
    const interactivos = [
      ...document.querySelectorAll(
        "a, button, input, select, [role='button'], [role='radio'], [role='searchbox']",
      ),
    ].filter((el) => visible(el) && !el.closest("nav[data-barra-lateral]"));
    for (const h1 of [...document.querySelectorAll("h1")].filter(visible)) {
      const a = h1.getBoundingClientRect();
      for (const el of interactivos) {
        if (el.contains(h1) || h1.contains(el)) continue;
        const b = el.getBoundingClientRect();
        if (
          a.left < b.right - 1 &&
          b.left < a.right - 1 &&
          a.top < b.bottom - 1 &&
          b.top < a.bottom - 1
        )
          fallas.push(`«${h1.textContent?.trim()}» encimado con «${nombre(el)}»`);
      }
    }
    for (const el of interactivos) {
      let fijo = false;
      for (let x: Element | null = el; x; x = x.parentElement) {
        const p = getComputedStyle(x).position;
        if (p === "fixed" || p === "sticky") {
          fijo = true;
          break;
        }
      }
      const b = el.getBoundingClientRect();
      if (b.bottom <= 0) continue;
      if ((fijo || window.scrollY === 0) && b.top < franja)
        fallas.push(`«${nombre(el)}» bajo la franja del sistema (y=${Math.round(b.top)})`);
    }
    return fallas;
  }, FRANJA);
}

for (const [ancho, alto] of [
  [820, 1180],
  [1024, 768],
  [1280, 800],
] as const) {
  test.describe(`iPad instalado a ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: alto }, hasTouch: true, userAgent: IPAD });

    for (const barra of ["abierta", "plegada"] as const) {
      test(`barra lateral ${barra}: título en su renglón y nada bajo la franja`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        const j = await sembrarJefatura();
        await relojEnVentanaEntrega(page, j.servicioId);
        await comoIpadInstalado(page, barra);
        await entrarJefe(page, j);
        await expect(page.locator("html")).toHaveAttribute("data-instalada", "");
        await expect(page.locator("html")).toHaveAttribute("data-ipad", "");
        const franja = (await page.locator("[data-franja-sistema]").boundingBox())!;
        expect(franja.height).toBeGreaterThanOrEqual(FRANJA);

        for (const ruta of PANTALLAS) {
          await page.goto(ruta);
          const h1 = page.locator("h1:visible").first();
          await expect(h1, ruta).toBeVisible();
          await page.waitForTimeout(400);
          expect(await fallasDelEncabezado(page), `${ruta} arriba`).toEqual([]);
          // Desplazado: lo pegado sigue fuera de la franja.
          await page.evaluate(() => window.scrollTo(0, 400));
          await page.waitForTimeout(300);
          expect(await fallasDelEncabezado(page), `${ruta} desplazada`).toEqual([]);
        }
      });
    }
  });
}
