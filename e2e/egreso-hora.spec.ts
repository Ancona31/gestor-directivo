import { expect, test, type Page } from "@playwright/test";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { estancia, pacienteEn } from "./apoyo/salidas";

/**
 * Hora real del egreso (f1-cierre-piso, punto 6): «Ahora» va precargada (el caso común no suma
 * toques: listo para alta → Egresar → Por sus medios → Egresar · Alta) y en el resumen se corrige a
 * una hora anterior; la base guarda la hora real y, aparte, la de captura, y lo marca como
 * registrado después.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(90_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");

test("«Ahora» por omisión sin toques de más; «Hace 1 h» guarda la hora real y la marca", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const a = await pacienteEn(s, {
    nombre: `Paciente Prueba Ahora ${s.sufijo}`,
    cama: "201",
    estado: "listo_para_alta",
  });
  const b = await pacienteEn(s, {
    nombre: `Paciente Prueba Tarde ${s.sufijo}`,
    cama: "202",
    estado: "listo_para_alta",
    ingresoHaceHoras: 30,
  });
  await entrarComoResidente(page, s);

  // Caso común: 3 toques después de abrir el embudo, como antes; la hora es la del servidor.
  await page.goto(`/censo/${a.estanciaId}/egreso`);
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await opcion(page, /^Por sus medios/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).getByRole("button", { name: /^Hora del egreso/ })).toContainText(
    "Ahora",
  );
  await opcion(page, "Egresar · Alta").click();
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  const ea = await estancia(a.estanciaId);
  expect(ea?.egreso_registrado_despues).toBe(false);
  expect(Date.parse(ea!.egreso_capturado_en!)).toBe(Date.parse(ea!.egreso_en!));

  // Registrado tarde: desde el resumen, «Hace 1 h».
  await page.goto(`/censo/${b.estanciaId}/egreso`);
  await opcion(page, /^Por sus medios/).click();
  await actual(page)
    .getByRole("button", { name: /^Hora del egreso/ })
    .click();
  await expect(pregunta(page)).toHaveText("¿A qué hora egresó?");
  const antes = Date.now();
  await opcion(page, /^Hace 1 h/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).getByRole("button", { name: /^Hora del egreso/ })).toContainText(
    /hoy|ayer/,
  );
  await opcion(page, "Egresar · Alta").click();
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  await expect(page.getByText(/registrado después/)).toBeVisible();
  const eb = await estancia(b.estanciaId);
  expect(eb?.egreso_registrado_despues).toBe(true);
  const declarada = Date.parse(eb!.egreso_en!);
  // Una hora antes de cuando se abrió el embudo (± el tiempo de la prueba).
  expect(Math.abs(antes - 3_600_000 - declarada)).toBeLessThan(120_000);
  expect(Date.parse(eb!.egreso_capturado_en!)).toBeGreaterThan(declarada + 3_000_000);
});

test("otra hora escrita: anterior al ingreso, la base la rechaza con su motivo", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const p = await pacienteEn(s, {
    nombre: `Paciente Prueba Reciente ${s.sufijo}`,
    cama: "203",
    estado: "listo_para_alta",
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${p.estanciaId}/egreso`);
  await opcion(page, /^Por sus medios/).click();
  await actual(page)
    .getByRole("button", { name: /^Hora del egreso/ })
    .click();
  // Ingresó hace un momento: las horas relativas que caen antes del ingreso no se ofrecen.
  await expect(actual(page).getByRole("button", { name: /^Hace 1 h/ })).toHaveCount(0);
  await opcion(page, /^Otra hora/).click();
  // Una hora antes de ahora (siempre en el pasado; antes del ingreso de hace un momento).
  const t = new Date(Date.now() - 3_600_000 - 6 * 3_600_000); // pared de Mérida (UTC−6)
  const hhmm = t.toISOString().slice(11, 16);
  await actual(page).locator("input").fill(hhmm);
  await actual(page).getByRole("button", { name: "Continuar" }).click();
  await opcion(page, "Egresar · Alta").click();
  await expect(page.getByText(/anterior al ingreso/)).toBeVisible();
  expect((await estancia(p.estanciaId))?.egreso_en).toBeNull();
});
