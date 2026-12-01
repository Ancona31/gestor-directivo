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

test("otra hora, ingresó hace un momento: sin paso del día; antes del ingreso no avanza", async ({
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
  // Ingresó hace un momento: las horas relativas que caen antes del ingreso no se ofrecen, y
  // «Otra hora» no pregunta el día (solo puede ser hoy).
  await expect(actual(page).getByRole("button", { name: /^Hace 1 h/ })).toHaveCount(0);
  await opcion(page, /^Otra hora$/).click();
  await expect(pregunta(page)).toHaveText("¿A qué hora egresó?");
  // Una hora antes de ahora (siempre en el pasado; antes del ingreso de hace un momento). Si
  // ahora es antes de la 01:00, esa hora es de ayer: también la rechaza (futura hoy).
  const t = new Date(Date.now() - 3_600_000 - 6 * 3_600_000); // pared de Mérida (UTC−6)
  const hhmm = t.toISOString().slice(11, 16);
  await actual(page).locator("input").fill(hhmm);
  await expect(actual(page).getByText(/anterior al ingreso|todavía no pasa/)).toBeVisible();
  await expect(actual(page).getByRole("button", { name: "Continuar" })).toBeDisabled();
  expect((await estancia(p.estanciaId))?.egreso_en).toBeNull();
});

test("otra hora: antier con un toque y su hora; se guarda la hora real (hasta 72 h)", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const p = await pacienteEn(s, {
    nombre: `Paciente Prueba Antier ${s.sufijo}`,
    cama: "204",
    estado: "listo_para_alta",
    ingresoHaceHoras: 80,
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${p.estanciaId}/egreso`);
  await opcion(page, /^Por sus medios/).click();
  await actual(page)
    .getByRole("button", { name: /^Hora del egreso/ })
    .click();
  // Toques desde el resumen: «Otra hora» (1), «Antier» (2), la hora y «Continuar» (3).
  await opcion(page, /^Otra hora · hoy, ayer o antier/).click();
  await expect(pregunta(page)).toHaveText("¿Qué día egresó?");
  await expect(actual(page).getByRole("button", { name: /^(Hoy|Ayer|Antier)/ })).toHaveCount(3);
  await opcion(page, /^Antier/).click();
  await expect(pregunta(page)).toHaveText("¿A qué hora egresó?");
  // Antier a mediodía: entre 36 y 60 h atrás a cualquier hora en que se corra.
  await actual(page).locator("input").fill("12:00");
  await actual(page).getByRole("button", { name: "Continuar" }).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).getByRole("button", { name: /^Hora del egreso/ })).toContainText(
    "antier 12:00",
  );
  // El día no lleva renglón propio en el resumen.
  await expect(actual(page).getByRole("button", { name: /^Día/ })).toHaveCount(0);
  await opcion(page, "Egresar · Alta").click();
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  await expect(page.getByText(/antier 12:00 · registrado después/)).toBeVisible();
  const e = await estancia(p.estanciaId);
  const declarada = Date.parse(e!.egreso_en!);
  const horas = (Date.now() - declarada) / 3_600_000;
  expect(horas).toBeGreaterThan(35.9);
  expect(horas).toBeLessThan(60.1);
  // 12:00 en Mérida (UTC−6) = 18:00 UTC.
  expect(new Date(declarada).toISOString().slice(11, 16)).toBe("18:00");
  expect(e?.egreso_registrado_despues).toBe(true);
});
