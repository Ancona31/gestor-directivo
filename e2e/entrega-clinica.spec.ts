import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { cierreAbiertoEnBD, enLaEntrega, relojALas, relojEnVentanaEntrega } from "./apoyo/entrega";
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

/**
 * Entrega clínica (entrevista del 2 dic, puntos 10–12; 0330), contra el Supabase local y con datos
 * ficticios: graves primero (todos, aunque no caigan en otra sección, y sin repetirse), una tarjeta
 * por paciente sin portadas, «Qué vigilar» opcional que queda guardado y lo leen los demás, y la
 * entrega fuera del horario en lectura con la última entrega. El «Recibido» de la guardia que entra
 * y su línea en el tablero se prueban en residentes-guardias.spec.ts; el rechazo en la base antes
 * de las 05:00, en supabase/tests/330_entrega_clinica.sql.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const siguiente = (page: Page) =>
  actual(page).getByRole("button", { name: "Siguiente" }).first().click();

function uuid(v: string) {
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new Error("id inválido");
  return v;
}

/** Un grave de días (no cae en ingresos ni en otra sección) y un ingreso de la guardia. */
async function conUnGrave() {
  const s = await sembrarCensoIngreso();
  const grave = `Paciente Prueba Grave ${s.sufijo}`;
  const ingreso = `Paciente Prueba Ingreso ${s.sufijo}`;
  const g = await pacienteEn(s, { nombre: grave, cama: "301", ingresoHaceHoras: 72 });
  // Ingresó en la guardia que se entrega (0331), a cualquier hora en que corra la prueba.
  await pacienteEn(s, { nombre: ingreso, cama: "302", ingresoEn: enLaEntrega(s.servicioId) });
  const c = await dispositivoDe(s.servicioId, s.residente);
  const { error } = await c.schema("app").rpc("fn_marcar_grave", {
    p_estancia: g.estanciaId,
    p_grave: true,
    p_motivo: "Sangrado activo",
  } as never);
  if (error) throw new Error(`grave: ${error.message}`);
  return { s, grave, ingreso, graveId: g.estanciaId };
}

test("graves primero, sin portadas; «Qué vigilar» de un toque queda guardado y lo leen los demás", async ({
  page,
  browser,
}) => {
  const { s, grave, ingreso, graveId } = await conUnGrave();
  // «Qué vigilar» lo anota quien cierra, dentro del horario de la base (0330).
  test.skip(!cierreAbiertoEnBD(s.servicioId), "La base está fuera del horario de la entrega");
  await relojEnVentanaEntrega(page, s.servicioId);
  await entrarComoResidente(page, s);
  await page.goto("/hoy/entrega");

  // La primera pantalla ya es el grave (de días: antes no salía en la entrega).
  const tarjeta = actual(page).locator("[data-tarjeta-entrega]");
  await expect(tarjeta).toContainText(grave);
  await expect(actual(page).locator("[data-separador-seccion='graves']")).toContainText(
    "Graves · 1",
  );
  await expect(tarjeta.locator("[data-etiqueta-seccion]")).toHaveText("Graves · 1 de 1");
  await expect(tarjeta.locator("[data-chip='grave']")).toBeVisible();
  await expect(tarjeta).toContainText("Sangrado activo");
  await expect(embudo(page).getByText("1 de 2", { exact: true }).first()).toBeVisible();

  // Qué vigilar: opcional, un toque abre; una sugerencia se guarda al tocarla.
  const abrir = tarjeta.locator("[data-vigilar-abrir]");
  await esperarHidratacion(abrir);
  await abrir.click();
  await tarjeta.locator("[data-sugerencia-vigilar='Sangrado']").click();
  await expect(tarjeta.locator("[data-sugerencia-vigilar='Sangrado']")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(tarjeta.locator("[data-vigilar-estado='guardado']")).toBeVisible();
  await tarjeta.locator("[data-vigilar-texto]").fill("Hb de control a las 12");
  await tarjeta.locator("[data-vigilar-texto]").blur();
  await expect
    .poll(() =>
      psql(`select array_to_string(etiquetas, ',') || '|' || coalesce(texto, '')
              from public.entrega_vigilar where estancia_id = '${uuid(graveId)}'`),
    )
    .toBe("Sangrado|Hb de control a las 12");

  // El siguiente es el ingreso, en su sección; el grave no se repite.
  await siguiente(page);
  await expect(tarjeta).toContainText(ingreso);
  await expect(actual(page).locator("[data-separador-seccion='ingresos']")).toBeVisible();
  await expect(embudo(page).getByText("2 de 2", { exact: true }).first()).toBeVisible();
  // Al regresar, lo anotado sigue ahí.
  await embudo(page).getByRole("button", { name: "Atrás" }).click();
  await expect(tarjeta).toContainText(grave);
  await expect(tarjeta.locator("[data-sugerencia-vigilar='Sangrado']")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(tarjeta.locator("[data-vigilar-texto]")).toHaveValue("Hb de control a las 12");

  // Un médico de base la lee: ve lo que vigilar, sin poder cambiarlo.
  const otro = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const lector = await otro.newPage();
  await relojEnVentanaEntrega(lector, s.servicioId);
  await lector.goto(`/e/${await crearEnlacePersona(s.servicioId, s.medicos[0].nombre)}`);
  await expect(lector).toHaveURL(/\/(hoy|inicio)$/);
  await lector.goto("/hoy/entrega");
  const suya = actual(lector).locator("[data-tarjeta-entrega]");
  await expect(suya).toContainText(grave);
  await expect(suya.locator("[data-vigilar-lectura]")).toContainText(
    "Vigilar: Sangrado · Hb de control a las 12",
  );
  await expect(suya.locator("[data-vigilar-abrir], [data-vigilar]")).toHaveCount(0);
  await otro.close();
});

// Pedido 115: Safari no suelta el campo al tocar un botón; el clic sin quitar el foco lo repite.
test("«Qué vigilar» escrito justo antes de «Siguiente» se guarda en su paciente", async ({
  page,
}) => {
  const { s, grave, ingreso, graveId } = await conUnGrave();
  test.skip(!cierreAbiertoEnBD(s.servicioId), "La base está fuera del horario de la entrega");
  await relojEnVentanaEntrega(page, s.servicioId);
  await entrarComoResidente(page, s);
  await page.goto("/hoy/entrega");
  const tarjeta = actual(page).locator("[data-tarjeta-entrega]");
  await expect(tarjeta).toContainText(grave);
  const abrir = tarjeta.locator("[data-vigilar-abrir]");
  await esperarHidratacion(abrir);
  await abrir.click();
  await tarjeta.locator("[data-vigilar-texto]").fill("Hb de control a las 12");
  await actual(page)
    .getByRole("button", { name: "Siguiente" })
    .first()
    .evaluate((b: HTMLElement) => b.click());
  await expect(tarjeta).toContainText(ingreso);
  await expect
    .poll(() =>
      psql(`select string_agg(estancia_id || '|' || coalesce(texto, ''), ',')
              from public.entrega_vigilar where servicio_id = '${uuid(s.servicioId)}'`),
    )
    .toBe(`${graveId}|Hb de control a las 12`);
});

test("«Qué vigilar»: escribir y tocar una sugerencia enseguida guarda las dos; al cambiar de app, lo escrito", async ({
  page,
}) => {
  const { s, grave, graveId } = await conUnGrave();
  test.skip(!cierreAbiertoEnBD(s.servicioId), "La base está fuera del horario de la entrega");
  await relojEnVentanaEntrega(page, s.servicioId);
  await entrarComoResidente(page, s);
  await page.goto("/hoy/entrega");
  const tarjeta = actual(page).locator("[data-tarjeta-entrega]");
  await expect(tarjeta).toContainText(grave);
  const abrir = tarjeta.locator("[data-vigilar-abrir]");
  await esperarHidratacion(abrir);
  await abrir.click();
  const guardado = () =>
    psql(`select array_to_string(etiquetas, ',') || '|' || coalesce(texto, '')
            from public.entrega_vigilar where estancia_id = '${uuid(graveId)}'`);
  // Todo antes de 0.7 s y sin soltar el campo, como en Safari.
  await tarjeta.locator("[data-vigilar-texto]").fill("Hb de control a las 12");
  const sangrado = tarjeta.locator("[data-sugerencia-vigilar='Sangrado']");
  await sangrado.evaluate((b: HTMLElement) => b.click());
  await page.waitForTimeout(2_500);
  expect(guardado()).toBe("Sangrado|Hb de control a las 12");
  await expect(sangrado).toHaveAttribute("aria-pressed", "true");

  // Con el reloj del aparato detenido, solo puede guardarlo el cambio de app.
  await page.evaluate(() => {
    window.setTimeout = (() => 0) as unknown as typeof window.setTimeout;
  });
  await tarjeta.locator("[data-vigilar-texto]").fill("Hb de control a las 18");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(guardado).toBe("Sangrado|Hb de control a las 18");
});

test("fuera del horario (04:30): se lee, con la última entrega; sin «Qué vigilar» ni «Entregar guardia»", async ({
  page,
}) => {
  const { s, grave } = await conUnGrave();
  await relojALas(page, s.servicioId, "04:30");
  await entrarComoResidente(page, s);
  await page.goto("/hoy/entrega");
  const tarjeta = actual(page).locator("[data-tarjeta-entrega]");
  await expect(tarjeta).toContainText(grave);
  const aviso = actual(page).locator("[data-aviso-fuera-de-horario]");
  await expect(aviso).toContainText("Fuera del horario de la entrega");
  await expect(aviso).toContainText("Se entrega desde las 05:00 (a tiempo, hasta las 19:00)");
  await expect(aviso.locator("[data-historial-entrega]")).toHaveText(
    "Aún no se ha entregado ninguna guardia.",
  );
  await expect(tarjeta.locator("[data-vigilar-abrir], [data-vigilar]")).toHaveCount(0);
  for (let i = 0; i < 10; i++) {
    if (!(await actual(page).getByRole("button", { name: "Siguiente" }).count())) break;
    await siguiente(page);
  }
  await expect(
    actual(page).getByText(/^Se entrega desde las 05:00, a tiempo hasta las 19:00 · /),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Entregar guardia" })).toHaveCount(0);
});
