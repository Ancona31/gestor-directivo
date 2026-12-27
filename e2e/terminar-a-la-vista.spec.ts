import { expect, test, type Page } from "@playwright/test";
import { sembrarCensoIngreso } from "./apoyo/censo";
import { elegirEnElPiso, ponerPin } from "./apoyo/piso";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePiso,
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
} from "./apoyo/supabase";

/**
 * «Terminar» en la computadora del piso: siempre a la vista, uno solo, y en computadora y tableta sin tapar
 * nada de la pantalla (va en la barra lateral, bajo el nombre). Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Lo que se toca y queda debajo del botón, por su texto. */
const tapados = (page: Page) =>
  page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find(
      (x) => x.innerText.trim() === "Terminar" && x.getClientRects().length > 0,
    )!;
    const t = b.getBoundingClientRect();
    /** La parte que se ve: sin lo que recortan las listas que se desplazan (la barra lateral, en una ventana baja). */
    const seVe = (x: HTMLElement) => {
      const { left, right, top, bottom, width } = x.getBoundingClientRect();
      const r = { left, right, top, bottom, width };
      for (let c = x.parentElement; c; c = c.parentElement) {
        if (getComputedStyle(c).overflowY === "visible") continue;
        const k = c.getBoundingClientRect();
        r.top = Math.max(r.top, k.top);
        r.bottom = Math.min(r.bottom, k.bottom);
      }
      return r;
    };
    return [
      ...document.querySelectorAll<HTMLElement>("a, button, input, [role=button], [role=radio]"),
    ]
      .filter((x) => x !== b && x.checkVisibility())
      .filter((x) => {
        const r = seVe(x);
        return (
          r.width > 1 &&
          r.bottom > r.top &&
          r.left < t.right - 1 &&
          r.right > t.left + 1 &&
          r.top < t.bottom - 1 &&
          r.bottom > t.top + 1
        );
      })
      .map((x) => x.innerText.trim() || x.getAttribute("aria-label"));
  });

/** Botones y enlaces de la barra lateral que nunca quedan al alcance del cursor, ni desplazándola con la rueda. */
async function sinAlcanzar(page: Page) {
  const barra = page.getByRole("navigation", { name: "Secciones" });
  const caja = (await barra.boundingBox())!;
  await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
  const alcanzados = new Set<number>();
  let total: string[] = [];
  for (let vuelta = 0; vuelta < 30; vuelta++) {
    const { nombres, aLaMano } = await barra.evaluate((nav) => {
      const todos = [...nav.querySelectorAll<HTMLElement>("a, button")].filter((x) =>
        x.checkVisibility(),
      );
      return {
        nombres: todos.map((x) => x.innerText.trim() || x.getAttribute("aria-label") || ""),
        aLaMano: todos.flatMap((x, i) => {
          const r = x.getBoundingClientRect();
          const encima = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return x.contains(encima) ? [i] : [];
        }),
      };
    });
    total = nombres;
    aLaMano.forEach((i) => alcanzados.add(i));
    if (alcanzados.size === total.length) break;
    await page.mouse.wheel(0, 40);
    await page.waitForTimeout(100);
  }
  expect(total).toContain("Terminar");
  expect(total.length).toBeGreaterThan(5);
  return total.filter((_, i) => !alcanzados.has(i));
}

test("computadora del piso: «Terminar» a la vista en todas, sin tapar ningún botón", async ({
  page,
}) => {
  test.slow();
  const s = await sembrarCensoIngreso();
  darPin(await idDe(s.servicioId, s.residente), "135792");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/e/${await crearEnlacePiso(s.servicioId)}`);
  await expect(page).toHaveURL(/\/desbloquear/);
  await elegirEnElPiso(page, s.residente);
  await ponerPin(page, "135792");
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  const boton = page.getByRole("button", { name: "Terminar", exact: true });
  for (const ancho of [1280, 820, 390]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    for (const ruta of ["/quirofano", "/hoy", "/hoy/pase", "/censo", "/pendientes", "/mas"]) {
      await page.goto(ruta);
      await expect(boton).toHaveCount(1);
      await expect(boton).toBeInViewport({ ratio: 1 });
      await page.waitForLoadState("networkidle");
      await expect(boton).toHaveCount(1);
      if (process.env.CAPTURAS)
        await page.screenshot({
          path: `${process.env.CAPTURAS}/${ancho}${ruta.replaceAll("/", "-")}.png`,
        });
      // En teléfono sigue flotando arriba.
      if (ancho >= 768) expect(await tapados(page), `${ruta} a ${ancho}`).toEqual([]);
    }
  }
  // Ventana ancha y muy baja: en el pase no hay barra lateral.
  for (const [width, height] of [
    [911, 430],
    [1024, 480],
  ]) {
    await page.setViewportSize({ width, height });
    for (const ruta of ["/hoy/pase", "/hoy"]) {
      await page.goto(ruta);
      await expect(boton).toHaveCount(1);
      await expect(boton).toBeInViewport({ ratio: 1 });
      await page.waitForLoadState("networkidle");
      await expect(boton).toHaveCount(1);
      if (process.env.CAPTURAS)
        await page.screenshot({
          path: `${process.env.CAPTURAS}/${width}${ruta.replaceAll("/", "-")}.png`,
        });
      expect(await tapados(page), `${ruta} a ${width} × ${height}`).toEqual([]);
      // Con tan poco alto la lista de la barra se desplaza: aun así se llega a todos los módulos y a «Terminar».
      if (ruta === "/hoy")
        expect(await sinAlcanzar(page), `sin alcanzar a ${width} × ${height}`).toEqual([]);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/quirofano");
  await esperarHidratacion(boton);
  await boton.click();
  await expect(page).toHaveURL(/\/desbloquear/);
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/desbloquear/);
});
