import { expect, test, type Page } from "@playwright/test";
import {
  crearEnlacePersona,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
} from "./apoyo/supabase";
import { entrarJefe } from "./apoyo/mi-servicio-bloques";
import { cuadros, ponerMedidor } from "./apoyo/medidor-barras";
import { quitarSesion } from "./apoyo/sesion";
import { esperarHidratacion } from "./apoyo/reposo";

// Barra lateral con módulos que se abren y se cierran (Ángel, 26 dic; maqueta «Barra lateral con módulos
// que se abren y cierran»). Contra el Supabase local, con datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const lateral = (page: Page) => page.getByRole("navigation", { name: "Secciones" });
const cabeza = (page: Page, modulo: string) =>
  lateral(page).locator(`[data-modulo='${modulo}'] > button`);
const enlace = (page: Page, nombre: string) =>
  lateral(page).getByRole("link", { name: nombre, exact: true });
const modulos = (page: Page) =>
  lateral(page)
    .locator("[data-modulo]")
    .evaluateAll((m) => m.map((x) => (x as HTMLElement).dataset.modulo));

async function entrar(page: Page, servicioId: string, nombre: string) {
  await quitarSesion(page);
  await page.goto(`/e/${await crearEnlacePersona(servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(lateral(page)).toContainText(nombre);
  await esperarHidratacion(cabeza(page, "piso"));
}

test("jefe: todos los módulos en todas las pantallas; los que faltan, con «pronto» y sin toque", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrarJefe(page, j);
  for (const ruta of [
    "/jefatura",
    "/hoy",
    "/quirofano",
    "/quirofano/colegiada",
    "/administrativo",
  ]) {
    await page.goto(ruta);
    await expect
      .poll(() => modulos(page), { message: ruta })
      .toEqual(["piso", "quirofano", "administrativo"]);
    for (const n of ["Censo", "Calendario", "Colegiada", "Solicitudes", "Ajustes de quirófano"])
      await expect(enlace(page, n), `${ruta}: ${n}`).toBeVisible();
    const pronto = lateral(page).locator("[data-bloque-pronto]");
    await expect(pronto).toHaveText(["Indicadorespronto"]);
    await expect(pronto.locator("a, button, [tabindex]")).toHaveCount(0);
  }
  // Inicio conserva su tablero; Configuración, lo suyo: volver, buscador y siete partes.
  await page.goto("/jefatura");
  await expect(enlace(page, "Tablero del servicio")).toHaveAttribute("aria-current", "page");
  await page.goto("/configuracion");
  await expect(lateral(page).getByRole("searchbox")).toBeVisible();
  await expect(lateral(page).getByRole("link", { name: /^Volver a/ })).toBeVisible();
  await expect(lateral(page).getByRole("listitem")).toHaveCount(7);
  await expect(lateral(page).locator("[data-modulo]")).toHaveCount(0);
});

test("médico y residente: solo los suyos y solo lo autorizado", async ({ page }) => {
  const j = await sembrarJefatura();
  for (const [nombre, quirofano] of [
    [j.medicos[0], ["Mi servicio", "Solicitar cirugía", "Mis solicitudes", "Vigencias"]],
    [j.residente, ["Mi servicio"]],
  ] as const) {
    await entrar(page, j.servicioId, nombre);
    expect(await modulos(page)).toEqual(["piso", "quirofano", "administrativo"]);
    await expect(lateral(page).locator("[data-modulo='quirofano']").getByRole("link")).toHaveText([
      ...quirofano,
    ]);
    await expect(lateral(page).locator("[data-bloque-pronto]")).toHaveCount(0);
    await expect(lateral(page).locator("[data-engrane]")).toHaveCount(0);
  }
});

test("cerrar deja a la vista la pantalla actual; navegar no lo cambia y recargar lo recuerda", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await ponerMedidor(page);
  await entrarJefe(page, j);
  await page.goto("/censo");
  await esperarHidratacion(cabeza(page, "piso"));
  await expect(cabeza(page, "piso")).toHaveAttribute("aria-expanded", "true");
  await expect(cabeza(page, "quirofano")).toHaveAttribute("aria-expanded", "true");
  await expect(cabeza(page, "piso")).toHaveAttribute("aria-controls", "modulo-piso");

  // Con teclado: el encabezado es un botón.
  await cabeza(page, "piso").focus();
  await page.keyboard.press("Enter");
  await expect(cabeza(page, "piso")).toHaveAttribute("aria-expanded", "false");
  await expect(cabeza(page, "piso")).toBeFocused();
  await expect(enlace(page, "Censo")).toBeVisible();
  await expect(enlace(page, "Resumen de piso")).toBeHidden();
  await cabeza(page, "quirofano").click();
  await expect(enlace(page, "Mi servicio")).toBeHidden();

  // Navegar: siguen cerrados, y la pantalla actual es la que se ve.
  await page
    .getByRole("navigation", { name: "Bloque" })
    .getByRole("link", { name: "Quirófano" })
    .click();
  await expect(page).toHaveURL(/\/quirofano$/);
  await expect(enlace(page, "Mi servicio")).toBeVisible();
  await expect(enlace(page, "Colegiada")).toBeHidden();
  await expect(enlace(page, "Censo")).toBeHidden();
  await page.goBack();
  await expect(enlace(page, "Censo")).toBeVisible();
  await expect(cabeza(page, "piso")).toHaveAttribute("aria-expanded", "false");

  // Recargar: cerrados desde el primer cuadro en que se ve la barra, sin parpadeo.
  await page.reload();
  await expect(lateral(page)).toContainText(j.jefe);
  await expect(page.locator("[data-engrane]")).toBeVisible();
  await page.waitForTimeout(600);
  const vistos = (await cuadros(page)).filter((c) => c.cajas.lateral);
  expect(vistos.length).toBeGreaterThan(3);
  expect(vistos.filter((c) => c.cerrados !== "piso quirofano")).toEqual([]);

  // Y se abre con un toque.
  await esperarHidratacion(cabeza(page, "piso"));
  await cabeza(page, "piso").click();
  await expect(enlace(page, "Resumen de piso")).toBeVisible();
  await expect(enlace(page, "Mi servicio")).toBeHidden();
});

test("cada persona, lo suyo en el mismo aparato; lo guardado no lleva su nombre", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrar(page, j.servicioId, j.medicos[0]);
  await cabeza(page, "quirofano").click();
  await expect(enlace(page, "Mi servicio")).toBeHidden();
  const guardado = await page.evaluate(() =>
    Object.entries({ ...localStorage }).filter(([k]) => k.startsWith("gd_barra_modulos")),
  );
  expect(guardado).toEqual([
    [`gd_barra_modulos:${await idDe(j.servicioId, j.medicos[0])}`, "quirofano"],
  ]);

  await entrar(page, j.servicioId, j.residente);
  await expect(enlace(page, "Mi servicio")).toBeVisible();
  await cabeza(page, "piso").click();
  await expect(enlace(page, "Censo")).toBeHidden();

  await entrar(page, j.servicioId, j.medicos[0]);
  await expect(enlace(page, "Mi servicio")).toBeHidden();
  await expect(enlace(page, "Censo")).toBeVisible();
});

test("tira plegada: un módulo cerrado es un ícono que lo abre, más la pantalla actual", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrarJefe(page, j);
  await page.goto("/censo");
  await esperarHidratacion(cabeza(page, "piso"));
  await cabeza(page, "piso").click();
  await cabeza(page, "quirofano").click();
  await cabeza(page, "administrativo").click();
  await page.getByRole("button", { name: "Plegar la barra lateral" }).click();
  await expect(lateral(page).getByRole("button", { name: "Abrir Piso" })).toBeVisible();
  await expect(enlace(page, "Censo")).toBeVisible();
  await expect(lateral(page).locator("[data-modulo] li:visible")).toHaveCount(1);
  await lateral(page).getByRole("button", { name: "Abrir Quirófano" }).click();
  // Abierto en la tira: solo sus destinos, sin encabezado.
  await expect(cabeza(page, "quirofano")).toBeHidden();
  await expect(enlace(page, "Mi servicio")).toBeVisible();
  await expect(lateral(page).locator("[data-bloque-pronto]:visible")).toHaveCount(0);
});

test("con el almacenamiento bloqueado o con datos rotos, todo abierto y se puede cerrar", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  await entrar(page, j.servicioId, j.residente);
  const llave = `gd_barra_modulos:${await idDe(j.servicioId, j.residente)}`;
  await page.evaluate((k) => localStorage.setItem(k, '{"piso":['), llave);
  await page.reload();
  await expect(enlace(page, "Censo")).toBeVisible();
  await expect(enlace(page, "Mi servicio")).toBeVisible();

  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("bloqueado", "SecurityError");
      },
    });
  });
  const errores: string[] = [];
  page.on("pageerror", (x) => errores.push(x.message));
  await page.reload();
  await expect(enlace(page, "Mi servicio")).toBeVisible();
  await esperarHidratacion(cabeza(page, "quirofano"));
  await cabeza(page, "quirofano").click();
  await expect(enlace(page, "Mi servicio")).toBeHidden();
  await enlace(page, "Censo").click();
  await expect(page).toHaveURL(/\/censo$/);
  await expect(enlace(page, "Mi servicio")).toBeHidden();
  expect(errores).toEqual([]);
});

test.describe("con el dedo", () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });

  test("encabezados y destinos de 44 px, abierta y en la tira", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await page.goto("/hoy");
    await esperarHidratacion(cabeza(page, "piso"));
    await cabeza(page, "quirofano").click();
    const chicos = () =>
      lateral(page)
        .locator("[data-modulo] :is(button, a)")
        .evaluateAll((x) =>
          x
            .map((e) => e.getBoundingClientRect())
            .filter((r) => r.width > 0 && (r.height < 43.5 || r.width < 43.5))
            .map((r) => `${r.width}×${r.height}`),
        );
    expect(await chicos()).toEqual([]);
    await page.getByRole("button", { name: "Plegar la barra lateral" }).click();
    await expect(lateral(page).getByRole("button", { name: "Abrir Quirófano" })).toBeVisible();
    await page.waitForTimeout(500);
    expect(await chicos()).toEqual([]);
  });
});

test("en una ventana baja, la pantalla actual queda a la vista en la barra", async ({ page }) => {
  const j = await sembrarJefatura();
  await entrarJefe(page, j);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/quirofano");
  const aLaVista = () =>
    lateral(page).evaluate((nav) => {
      const e = nav.querySelector("li [aria-current=page]")!;
      const caja = nav.querySelector(".overflow-y-auto")!.getBoundingClientRect();
      const r = e.getBoundingClientRect();
      return r.top >= caja.top - 0.5 && r.bottom <= caja.bottom + 0.5;
    });
  await expect(enlace(page, "Mi servicio")).toHaveAttribute("aria-current", "page");
  await page.waitForTimeout(800);
  expect(await aLaVista()).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  // Un giro de verdad pinta el tamaño nuevo antes de volver.
  await page.evaluate(
    () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))),
  );
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(aLaVista).toBe(true);
});
