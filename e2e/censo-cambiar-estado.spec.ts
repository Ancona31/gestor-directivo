import { expect, test, type Locator, type Page } from "@playwright/test";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { estancia, pacienteEn } from "./apoyo/salidas";

/**
 * «Cambiar estado» desde el censo (f1-cierre-piso, punto 1): el embudo «estado» que la ficha
 * anunciaba («Más › Cambiar estado a mano», antes «Próximamente») existe y se abre igual desde la
 * fila de la tabla (escritorio) y desde la línea del estado de la ficha (teléfono). Un toque elige
 * el estado y guarda; «en evolución» y «alta demorada» piden su motivo. Con Deshacer.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(90_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");

async function toca(l: Locator, cuenta: { n: number }) {
  await expect(l).toBeEnabled();
  await l.click();
  cuenta.n++;
}

test.describe("teléfono", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("desde la ficha: listo para alta en 3 toques (fila, estado, opción) y Deshacer", async ({
    page,
  }) => {
    const s = await sembrarCensoIngreso();
    const { estanciaId } = await pacienteEn(s, {
      nombre: `Paciente Prueba Estado ${s.sufijo}`,
      cama: "201",
      estado: "en_evolucion",
      motivo: "Manejo médico",
    });
    await entrarComoResidente(page, s);
    const t = { n: 0 };
    await page.goto(`/censo?paciente=${estanciaId}`);
    t.n++;
    const linea = page.locator("[data-cambiar-estado]:visible").first();
    await expect(linea).toContainText("En evolución");
    await toca(linea, t);
    await expect(pregunta(page)).toHaveText("¿A qué estado?");
    // No ofrece el estado en el que ya está.
    await expect(actual(page).getByRole("button", { name: /^En evolución/ })).toHaveCount(0);
    await toca(opcion(page, /^Listo para alta/), t);
    await expect(resultado(page)).toHaveText("Listo para alta");
    expect(t.n, "toques").toBeLessThanOrEqual(3);
    expect((await estancia(estanciaId))?.estado).toBe("listo_para_alta");

    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(resultado(page)).toHaveText("Sigue en en evolución");
    const e = await estancia(estanciaId);
    expect(e?.estado).toBe("en_evolucion");
    expect(e?.estado_motivo).toBe("Manejo médico");
  });

  test("en evolución pide el motivo (un toque) y «Otro motivo» se escribe", async ({ page }) => {
    const s = await sembrarCensoIngreso();
    const a = await pacienteEn(s, {
      nombre: `Paciente Prueba Evolucion ${s.sufijo}`,
      cama: "202",
      estado: "listo_para_alta",
    });
    await entrarComoResidente(page, s);
    await page.goto(`/censo/${a.estanciaId}/estado`);
    await opcion(page, /^En evolución/).click();
    await expect(pregunta(page)).toHaveText("¿Por qué en evolución?");
    await opcion(page, /^Otro motivo/).click();
    await expect(pregunta(page)).toHaveText("¿Cuál es el motivo?");
    await actual(page).getByRole("textbox").fill("Espera de resultado de cultivo");
    await actual(page).getByRole("button", { name: "Guardar" }).click();
    await expect(resultado(page)).toHaveText("En evolución");
    const e = await estancia(a.estanciaId);
    expect(e?.estado).toBe("en_evolucion");
    expect(e?.estado_motivo).toBe("Espera de resultado de cultivo");
  });
});

test.describe("escritorio", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("desde la fila de la tabla: el estado abre el embudo; alta demorada con su causa", async ({
    page,
  }) => {
    const s = await sembrarCensoIngreso();
    const nombre = `Paciente Prueba Tabla ${s.sufijo}`;
    const { estanciaId } = await pacienteEn(s, {
      nombre,
      cama: "203",
      estado: "listo_para_alta",
    });
    await entrarComoResidente(page, s);
    await page.goto("/censo");
    const fila = page.getByRole("row").filter({ hasText: nombre });
    await expect(fila).toBeVisible();
    await fila.getByRole("link", { name: /^Cambiar estado de/ }).click();
    await expect(page).toHaveURL(new RegExp(`/censo/${estanciaId}/estado$`));
    await expect(pregunta(page)).toHaveText("¿A qué estado?");
    await opcion(page, /^Alta demorada/).click();
    await expect(pregunta(page)).toHaveText("¿Por qué sigue en piso?");
    await opcion(page, /^Papeleo/).click();
    await expect(resultado(page)).toHaveText("Alta demorada");
    const e = await estancia(estanciaId);
    expect(e?.estado).toBe("alta_demorada");
    expect(e?.estado_motivo).toBe("Papeleo");
    // «Listo» regresa al censo, con el paciente en su nuevo grupo.
    await page.getByRole("button", { name: "Listo" }).click();
    await expect(page).toHaveURL(/\/censo(\?|$)/);
    await expect(fila.getByRole("link", { name: /^Cambiar estado de/ })).toContainText(
      "Alta demorada",
    );
  });
});
