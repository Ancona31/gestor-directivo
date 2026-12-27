import { expect, test, type Page } from "@playwright/test";
import {
  abrirSemana,
  chip,
  clave,
  diasALaVista,
  entrarJefe,
  espacio,
  quieto,
  recargar,
  sembrarMiServicio,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import { cajaVisible } from "./apoyo/caja-visible";

/**
 * Las vistas de «Mi servicio» en escritorio (correcciones de Ángel, 22-dic):
 *  1. Semana: días enteros y legibles que se desplazan de lado DENTRO del calendario, con las salas
 *     fijas; abre en el día elegido; arrastrar a la orilla lo desplaza; la barra solo al moverse.
 *  2. Mes: se entra todas las veces (antes, la segunda ya no).
 *  3. Día: una tarjeta por sala y una línea entre turnos.
 *  4. Turno lleno: si la duración llena el turno, cuenta como completo y no queda «+»; al acortarla
 *     vuelve el lugar. Semana, Día y Mes cuentan los mismos libres.
 * Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.describe.configure({ mode: "serial" });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

let e: Escenario;
test.beforeAll(async () => {
  e = await sembrarMiServicio();
});

const lienzo = (page: Page) => page.locator("[data-ms-lienzo]");
const vista = (page: Page, v: string) => page.locator(`button[data-ms-vista='${v}']`);
const sinDesborde = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
/** El día queda pegado a la columna fija (el primero a la vista). */
const primero = (page: Page, f: string) =>
  page.evaluate(
    (dia) =>
      Math.abs(
        document.querySelector(`.ms-dia[data-dia="${dia}"]`)!.getBoundingClientRect().left -
          document.querySelector(".ms-canal")!.getBoundingClientRect().right,
      ),
    f,
  );

test("Semana: días enteros, desplazamiento interno, salas fijas y abre en el día elegido", async ({
  page,
}) => {
  await entrarJefe(page, e.j);
  for (const [ancho, dias] of [
    [1366, 3],
    [1920, 5],
  ]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    await abrirSemana(page, e);
    await expect.poll(() => diasALaVista(page)).toEqual({ enteros: dias, cortados: 0 });
    await sinDesborde(page);
    // El renglón trae los datos completos.
    await expect(chip(page, e.prog.ana)).toContainText("Ana Sofía Pech Tzuc · 47 a");
    await expect(chip(page, e.prog.ana)).toContainText("81.54");
    // De lado: la columna de salas no se mueve y el imán deja días enteros.
    const sala = page.locator(`[data-ms-sala='${e.sala1}']`);
    const x0 = (await cajaVisible(sala)).x;
    await page.mouse.move(900, 500);
    await page.mouse.wheel(400, 0);
    await expect.poll(() => lienzo(page).evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
    await expect(lienzo(page)).toHaveAttribute("data-desplazando", "");
    await expect(lienzo(page)).not.toHaveAttribute("data-desplazando", "", { timeout: 4000 });
    expect(Math.abs((await cajaVisible(sala)).x - x0)).toBeLessThanOrEqual(1);
    await expect.poll(() => diasALaVista(page)).toEqual({ enteros: dias, cortados: 0 });
    await sinDesborde(page);
  }
  // Abre en el día elegido.
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto(`/quirofano?vista=semana&fecha=${e.dia(3)}`);
  // Oculta (mientras llega) todo mide 0 y «pegado a la columna» se cumpliría solo.
  await expect(page.locator(`.ms-dia[data-dia="${e.dia(3)}"]`)).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => primero(page, e.dia(3))).toBeLessThanOrEqual(1);
  // Y «Hoy» trae la semana de hoy con hoy a la vista.
  await page.locator("[data-ms-ir-hoy]").click();
  // (En domingo «Hoy» abre la semana siguiente: su lunes.)
  await expect(page.locator(`[data-ms-dia='${e.lunes}']`)).toHaveCount(
    psql("select extract(isodow from app.hoy_de_la_unidad('" + e.unidadId + "'))") === "7" ? 1 : 0,
    { timeout: 20_000 },
  );
  await expect(page.locator(".ms-dia").first()).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const r = (document.querySelector(".ms-dia[data-hoy]") ??
          document.querySelector(".ms-dia"))!.getBoundingClientRect();
        const l = document.querySelector("[data-ms-lienzo]")!.getBoundingClientRect();
        const c = document.querySelector(".ms-canal")!.getBoundingClientRect().right;
        return r.left >= c - 1 && r.right <= l.right + 1;
      }),
    )
    .toBe(true);
});

test("Arrastrar a la orilla desplaza el calendario", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  await quieto(page);
  const a = await cajaVisible(chip(page, e.prog.luis));
  const l = await cajaVisible(lienzo(page));
  await page.mouse.move(a.x + 40, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(a.x + 60, a.y + 26, { steps: 4 });
  await page.mouse.move(l.x + l.width - 12, a.y + 26, { steps: 10 });
  await page.waitForFunction(
    () => document.querySelector("[data-ms-lienzo]")!.scrollLeft > 500,
    undefined,
    { timeout: 10_000 },
  );
  // Junto a la orilla el calendario no se detiene: como una persona, primero se sale de ella y, si el
  // jueves ya se pasó de largo, se regresa por la otra. Con el calendario quieto se mide y se suelta.
  const k = clave(e.sala1, e.dia(3), "matutino", 1);
  const jueves = espacio(page, k);
  const fija = await page.locator(".ms-canal").evaluate((el) => el.getBoundingClientRect().right);
  await expect(async () => {
    await page.mouse.move(l.x + l.width / 2, a.y + 26, { steps: 4 });
    const x0 = await lienzo(page).evaluate((el) => el.scrollLeft);
    await page.waitForTimeout(100);
    expect(await lienzo(page).evaluate((el) => el.scrollLeft)).toBe(x0);
    const b = await cajaVisible(jueves);
    const centro = b.x + b.width / 2;
    // Lejos de las dos orillas (56 px): llevarlo ahí ya no desplaza nada.
    const falta = centro < fija + 60 ? -1 : centro > l.x + l.width - 60 ? 1 : 0;
    if (falta)
      await page.mouse.move(falta < 0 ? fija + 12 : l.x + l.width - 12, a.y + 26, { steps: 4 });
    expect(falta).toBe(0);
  }).toPass({ timeout: 20_000, intervals: [100] });
  const b = await cajaVisible(jueves);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await expect(jueves).toHaveAttribute("data-ms-encima", "ok");
  await page.mouse.up();
  await expect(
    page.locator(`[data-ms-turno='${e.sala1}|${e.dia(3)}|matutino'] [data-ms-chip]`),
  ).toContainText("Luis Chan May");
  await sinDesborde(page);
});

test("Mes: se entra cada vez, desde Semana, Día y tras tocar un día", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  await entrarJefe(page, e.j);
  await abrirSemana(page, e);
  const mes = page.locator("[data-ms-rejilla='mes']");
  for (const otra of ["semana", "dia", "semana"]) {
    await vista(page, "mes").click();
    await expect(mes).toBeVisible({ timeout: 20_000 });
    await expect(vista(page, "mes")).toHaveAttribute("aria-pressed", "true");
    await vista(page, otra).click();
    await expect(page.locator(`[data-ms-rejilla='${otra}']`)).toBeVisible();
    await expect(mes).toHaveCount(0);
  }
  await vista(page, "mes").click();
  await expect(mes).toBeVisible({ timeout: 20_000 });
  // Un día de otra semana, y de regreso sin esperar a que llegue.
  await page.locator(`[data-ms-mes-dia='${e.lunes.slice(0, 8)}10']`).click();
  await vista(page, "mes").click();
  await expect(mes).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await expect(mes).toBeVisible();
  // El mes siguiente también se abre.
  await page.locator("[data-ms-siguiente]").click();
  await expect(page.locator(`[data-ms-mes-dia='${e.lunes.slice(0, 8)}10']`)).toHaveCount(0, {
    timeout: 20_000,
  });
  await expect(mes).toBeVisible();
});

test("Día: una tarjeta por sala, separadas, y una línea entre turnos", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    const ctx = await browser.newContext({
      viewport: { width: 1366, height: 800 },
      colorScheme,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await entrarJefe(page, e.j);
    await page.goto(`/quirofano?vista=dia&fecha=${e.lunes}`);
    const tarjetas = page.locator("[data-ms-rejilla='dia'] .ms-sala-f");
    await expect(tarjetas).toHaveCount(2);
    // El servidor manda la pantalla por partes y llega oculta: contada no es pintada (mediría 0).
    for (const t of await tarjetas.all()) await expect(t).toBeVisible();
    const m = await page.evaluate(() => {
      const [a, b] = [...document.querySelectorAll(".ms-sala-f")].map((x) =>
        x.getBoundingClientRect(),
      );
      const d = [...document.querySelectorAll(".ms-div-t")];
      return {
        hueco: b.top - a.bottom,
        lineas: d.length,
        alto: d[0].getBoundingClientRect().height - a.height,
      };
    });
    expect(m.hueco).toBeGreaterThanOrEqual(8);
    expect(m.lineas).toBe(2);
    expect(Math.abs(m.alto)).toBeLessThanOrEqual(1);
    await ctx.close();
  }
});

test("Turno lleno: cuenta como completo, sin «+», y vuelve al acortar", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  await entrarJefe(page, e.j);
  const f = e.dia(2);
  const k = clave(e.sala2, f, "matutino", 1);
  const turno = page.locator(`[data-ms-turno='${e.sala2}|${f}|matutino']`);
  const libresDelDia = async () => {
    const t = await page.locator(`[data-ms-dia='${f}'] .ms-hd-l2`).textContent();
    return Number(/(\d+) libres?/.exec(t ?? "")?.[1]);
  };
  await abrirSemana(page, e);
  const antes = await libresDelDia();
  const alto = (await cajaVisible(turno.first())).height;
  // Karla (120 min) se programa y se le pone todo el turno: 5 h 30.
  await page.locator(`[data-ms-libre='${k}']`).click();
  await page.locator(`[data-ms-elegir='${e.cx.karla}']`).click();
  await expect(turno.locator("[data-ms-chip]")).toContainText("Karla");
  // Su id es el de la base cuando deja de decir «Guardando».
  await expect(page.locator("[data-ms-guardando]")).toHaveCount(0, { timeout: 15_000 });
  const id = (await turno.locator("[data-ms-chip]").getAttribute("data-ms-chip"))!;
  const poner = async (min: number) => {
    psql(
      `update public.mesa_cirugia_datos set duracion_min = ${min} where ref_id = '${e.cx.karla}'`,
    );
    psql(`select set_config('app.mesa_escribe', '1', false);
          update public.programaciones_quirofano set fin = inicio + interval '${min} minutes' where id = '${id}'`);
  };
  await poner(315);
  await recargar(page, chip(page, id));
  await chip(page, id).click();
  await page.getByRole("button", { name: "Agregar 15 minutos" }).click();
  await expect(page.locator(".ms-ficha-lleno")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chip(page, id)).toHaveAttribute("data-completo", "true");
  await expect(turno.locator("[data-libre]")).toHaveCount(0);
  expect((await cajaVisible(chip(page, id))).height).toBeGreaterThan(alto * 1.9);
  expect(await libresDelDia()).toBe(antes - 2);
  // El Mes cuenta lo mismo; el Día tampoco ofrece lugar.
  await vista(page, "mes").click();
  await expect(page.locator(`[data-ms-mes-dia='${f}'] .ms-mdia-n`)).toContainText(
    `· ${antes - 2} libre`,
  );
  await page.locator(`[data-ms-mes-dia='${f}']`).click();
  await expect(chip(page, id)).toHaveAttribute("data-completo", "true");
  await expect(turno.locator("[data-libre]")).toHaveCount(0);
  // Se acorta: deja de ser completo y vuelve el «+».
  await chip(page, id).click();
  await page.getByRole("button", { name: "Quitar 15 minutos" }).click();
  await page.keyboard.press("Escape");
  await expect(chip(page, id)).not.toHaveAttribute("data-completo", "true");
  await expect(turno.locator("[data-ms-libre]")).toHaveCount(1);
});
