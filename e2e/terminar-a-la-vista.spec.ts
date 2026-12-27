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
    return [
      ...document.querySelectorAll<HTMLElement>("a, button, input, [role=button], [role=radio]"),
    ]
      .filter((x) => x !== b && x.checkVisibility())
      .filter((x) => {
        const r = x.getBoundingClientRect();
        return (
          r.width > 1 &&
          r.left < t.right - 1 &&
          r.right > t.left + 1 &&
          r.top < t.bottom - 1 &&
          r.bottom > t.top + 1
        );
      })
      .map((x) => x.innerText.trim() || x.getAttribute("aria-label"));
  });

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
