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
  "/quirofano/solicitudes",
  // La mesa de la colegiada (sin ciclo: su barra, el selector de vistas y la rejilla vacía).
  "/quirofano/colegiada",
  // Configuración en siete partes (entrega 1): la raíz y un grupo de Piso.
  "/configuracion",
  "/configuracion/piso/camas",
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

/** El título visible de la pantalla: su h1 o, en un embudo a pantalla completa (la entrega de
 * guardia es un <dialog> modal), la pregunta del paso. */
const TITULO = "h1:visible, dialog[open] [data-pregunta]:visible";

/**
 * Lo que falle en el encabezado: el título cruzado con un buscador, botón o enlace (fuera de la
 * barra lateral), o algo interactivo fijo o pegado de arriba dentro de la franja del sistema. Con
 * un <dialog> modal abierto solo cuenta lo de adentro (lo de atrás queda tapado e inerte). Si el
 * título va en una barra fija o pegada, lo que se desplaza POR DEBAJO de ella no es choque: se
 * comprueba con el punto de encima (elementFromPoint) que la barra lo tape y no al revés.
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
    const fijoOPegado = (el: Element) => {
      const p = getComputedStyle(el).position;
      return p === "fixed" || p === "sticky";
    };
    const modal = document.querySelector("dialog[open]");
    const dentro = (el: Element) => !modal || modal.contains(el);
    const interactivos = [
      ...document.querySelectorAll(
        "a, button, input, select, [role='button'], [role='radio'], [role='searchbox']",
      ),
    ].filter((el) => visible(el) && dentro(el) && !el.closest("nav[data-barra-lateral]"));
    const titulos = modal
      ? [...modal.querySelectorAll("h1, [data-pregunta]")]
      : [...document.querySelectorAll("h1")];
    for (const h1 of titulos.filter(visible)) {
      const a = h1.getBoundingClientRect();
      // La barra fija o pegada que lleva el título (BarraHerramientas del escritorio), si la hay.
      let barra: Element | null = null;
      for (let x = h1.parentElement; x && x !== document.body; x = x.parentElement)
        if (fijoOPegado(x)) {
          barra = x;
          break;
        }
      for (const el of interactivos) {
        if (el.contains(h1) || h1.contains(el)) continue;
        const b = el.getBoundingClientRect();
        if (!(
          a.left < b.right - 1 &&
          b.left < a.right - 1 &&
          a.top < b.bottom - 1 &&
          b.top < a.bottom - 1
        ))
          continue;
        if (barra && !barra.contains(el)) {
          const x = (Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2;
          const y = (Math.max(a.top, b.top) + Math.min(a.bottom, b.bottom)) / 2;
          const encima = document.elementFromPoint(x, y);
          if (encima && barra.contains(encima)) continue;
        }
        fallas.push(`«${h1.textContent?.trim()}» encimado con «${nombre(el)}»`);
      }
    }
    for (const el of interactivos) {
      let fijo = false;
      for (let x: Element | null = el; x; x = x.parentElement) {
        if (fijoOPegado(x)) {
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
          await expect(page.locator(TITULO).first(), ruta).toBeVisible();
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

// Configuración › Personas y acceso en el teléfono (390 px; entrega 2A): con seis pestañas
// (Solicitudes, Médicos de base, Residentes, Colegiada, Proveedores, Equipos) la tira se desplaza de
// lado DENTRO de su contenedor: ningún nombre recortado ni encimado y la página no se mueve de lado.
// (Las pestañas de la configuración del quirófano de antes ya no existen: sus grupos están en
// Configuración › Quirófano.)
test.describe("Pestañas de Personas y acceso a 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("las seis pestañas se ven enteras, sin deslizar, sin recortar texto ni mover la página", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await page.goto("/configuracion/personas");
    const barra = page.locator("[data-pestanas-personas]");
    await expect(barra).toBeVisible();
    await expect(barra.locator("[data-pestana]")).toHaveCount(6);
    const medir = () =>
      barra.evaluate((nav) => {
        const caja = nav.getBoundingClientRect();
        const pestanas = [...nav.querySelectorAll<HTMLElement>("[data-pestana]")].map((p) => {
          const r = p.getBoundingClientRect();
          return {
            nombre: p.textContent ?? "",
            izquierda: r.left,
            derecha: r.right,
            arriba: r.top,
            abajo: r.bottom,
            recortado: p.scrollWidth > p.clientWidth + 0.5,
          };
        });
        return {
          caja: { izquierda: caja.left, derecha: caja.right },
          desborda: nav.scrollWidth > nav.clientWidth,
          pagina: document.documentElement.scrollWidth,
          ventana: window.innerWidth,
          pestanas,
        };
      });
    const m = await medir();
    expect(m.pagina, "la página no se desplaza de lado").toBeLessThanOrEqual(m.ventana);
    expect(m.caja.derecha).toBeLessThanOrEqual(m.ventana);
    expect(m.pestanas.filter((p) => p.recortado).map((p) => p.nombre)).toEqual([]);
    // Todas dentro de la caja, a la vista y sin encimarse (dos renglones de tres).
    expect(m.desborda, "no hay nada que deslizar").toBe(false);
    for (const p of m.pestanas) {
      expect(p.izquierda, `«${p.nombre}» se sale por la izquierda`).toBeGreaterThanOrEqual(
        m.caja.izquierda - 0.5,
      );
      expect(p.derecha, `«${p.nombre}» se sale por la derecha`).toBeLessThanOrEqual(
        m.caja.derecha + 0.5,
      );
    }
    for (let i = 0; i < m.pestanas.length; i++)
      for (let k = i + 1; k < m.pestanas.length; k++) {
        const a = m.pestanas[i];
        const b = m.pestanas[k];
        const cruzan =
          a.izquierda < b.derecha - 0.5 &&
          b.izquierda < a.derecha - 0.5 &&
          a.arriba < b.abajo - 0.5 &&
          b.arriba < a.abajo - 0.5;
        expect(cruzan, `«${a.nombre}» encimada con «${b.nombre}»`).toBe(false);
      }
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  });
});
