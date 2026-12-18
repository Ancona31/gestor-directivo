import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import { camasDelCatalogo, fijarUnidadesDestino, pacienteEn } from "./apoyo/salidas";

/**
 * Capturas de "Fuera de la unidad" (docs/capturas/f1-fuera-de-la-unidad/), 390 y 1440, claro y
 * oscuro: el embudo, el censo con pacientes fuera, la ficha, Hoy en el piso y el regreso. Solo
 * con CAPTURAS_FUERA=1.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_FUERA, "Solo con CAPTURAS_FUERA=1");
test.setTimeout(300_000);
const DIR = resolve("docs/capturas/f1-fuera-de-la-unidad");
mkdirSync(DIR, { recursive: true });

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const boton = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
async function foto(page: Page, n: string) {
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${DIR}/${n}.jpg`, type: "jpeg", quality: 74 });
}
async function abrir(page: Page, ruta: string) {
  await page.goto(ruta);
  await page.waitForLoadState("load");
}

for (const [ancho, alto, tema] of [
  [390, 844, "light"],
  [390, 844, "dark"],
  [1440, 900, "light"],
  [1440, 900, "dark"],
] as const) {
  test(`capturas ${ancho} ${tema}`, async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: alto },
      deviceScaleFactor: ancho === 390 ? 2 : 1,
      colorScheme: tema,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    const n = (x: string) => `${ancho}-${tema === "light" ? "claro" : "oscuro"}-${x}`;
    const s = await sembrarCensoIngreso();
    await camasDelCatalogo(s, ["101", "102", "103", "104", "105"]);
    fijarUnidadesDestino(s.servicioId, ["HGZ de prueba 1", "UMAE de prueba", "Clínica de prueba"]);
    const fuera = await pacienteEn(s, { nombre: "Paciente Prueba Tomografía", cama: "101" });
    const grave = await pacienteEn(s, { nombre: "Paciente Prueba Grave", cama: "102" });
    const viejo = await pacienteEn(s, { nombre: "Paciente Prueba Interconsulta", cama: "103" });
    const piso = await pacienteEn(s, { nombre: "Paciente Prueba Piso", cama: "104" });
    await pacienteEn(s, { nombre: "Paciente Prueba Sala", cama: "105" });
    const c = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
    const sale = async (id: string, destino: string, motivo: string) => {
      const { error } = await c.schema("app").rpc("fn_sale_de_unidad", {
        p_estancia: id,
        p_destino: destino,
        p_motivo: motivo,
        p_guarda_cama: true,
      } as never);
      if (error) throw new Error(error.message);
    };
    await sale(fuera.estanciaId, "HGZ de prueba 1", "estudio");
    await sale(grave.estanciaId, "UMAE de prueba", "procedimiento");
    await c.schema("app").rpc("fn_marcar_grave", {
      p_estancia: grave.estanciaId,
      p_grave: true,
      p_motivo: "Desaturación",
    } as never);
    await sale(viejo.estanciaId, "Clínica de prueba", "interconsulta");
    // La de interconsulta salió hace 9 h: pasa del umbral de 8 h (tono de atención).
    psql(`begin;
          alter table public.salidas_de_unidad disable trigger fijo;
          update public.salidas_de_unidad set salio_en = salio_en - interval '9 hours',
                 creado_en = creado_en - interval '9 hours'
           where estancia_id = '${viejo.estanciaId}' and cierre is null;
          alter table public.salidas_de_unidad enable trigger fijo;
          commit;`);

    await entrarComoResidente(page, s);

    // Censo con pacientes fuera (lista en el teléfono, tabla en escritorio).
    await abrir(page, "/censo");
    await expect(page.locator("[data-fuera]:visible").first()).toBeVisible({ timeout: 20_000 });
    await foto(page, n("01-censo-fuera"));

    // Ficha: la tarjeta sobria con "Regresó"; la de más de 8 h, en tono de atención.
    await abrir(page, `/censo?paciente=${fuera.estanciaId}`);
    await expect(page.locator("[data-tarjeta-fuera]:visible")).toBeVisible({ timeout: 20_000 });
    await foto(page, n("02-ficha-fuera"));
    await abrir(page, `/censo?paciente=${viejo.estanciaId}`);
    await expect(page.locator("[data-tarjeta-fuera]:visible [data-alerta]")).toBeVisible({
      timeout: 20_000,
    });
    await foto(page, n("03-ficha-fuera-8h"));
    await abrir(page, `/censo?paciente=${grave.estanciaId}`);
    await expect(page.locator("[data-tarjeta-fuera]:visible")).toBeVisible({ timeout: 20_000 });
    await foto(page, n("04-ficha-grave-y-fuera"));

    // El embudo "Sale de la unidad".
    await abrir(page, `/censo/${piso.estanciaId}/fuera`);
    await expect(pregunta(page)).toHaveText("¿A qué unidad va?", { timeout: 20_000 });
    await foto(page, n("05-embudo-destino"));
    await boton(page, /^HGZ de prueba 1/).click();
    await expect(pregunta(page)).toHaveText("¿A qué va?");
    await foto(page, n("06-embudo-motivo"));
    await boton(page, /^Estudio/).click();
    await expect(pregunta(page)).toHaveText("¿A qué hora salió?");
    await foto(page, n("07-embudo-hora"));
    await boton(page, /^Ahora/).click();
    await expect(pregunta(page)).toHaveText("¿Se guarda su cama?");
    await boton(page, /^Se guarda/).click();
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await foto(page, n("08-embudo-resumen"));
    await boton(page, "Registrar salida").click();
    await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
      "Fuera de la unidad",
    );
    await foto(page, n("09-embudo-hecho"));

    // Hoy en el piso: la cifra (con su alerta) y la lista con "Regresó".
    await abrir(page, "/hoy");
    const cifra = page.getByRole("button", { name: /fuera de la unidad/ });
    await expect(cifra).toBeVisible({ timeout: 20_000 });
    await foto(page, n("10-hoy-fuera"));
    await cifra.click();
    await expect(page.getByRole("dialog", { name: /Fuera de la unidad/ })).toBeVisible();
    await foto(page, n("11-hoy-lista-fuera"));

    // Regreso: a otra hora (embudo) y de un toque desde la ficha, con "Otra cama".
    await abrir(page, `/censo/${piso.estanciaId}/regreso`);
    await expect(pregunta(page)).toHaveText("¿A qué hora regresó?", { timeout: 20_000 });
    await foto(page, n("12-regreso-hora"));
    await abrir(page, `/censo?paciente=${fuera.estanciaId}`);
    const tarjeta = page.locator("[data-tarjeta-fuera]:visible");
    await expect(tarjeta).toBeVisible({ timeout: 20_000 });
    await tarjeta.getByRole("button", { name: /^Regresó/ }).click();
    await expect(page.getByRole("button", { name: "Volvió a otra cama" }).first()).toBeVisible();
    await foto(page, n("13-regreso-aviso"));
    await abrir(page, `/censo/${piso.estanciaId}/regreso`);
    await expect(pregunta(page)).toHaveText("¿A qué hora regresó?", { timeout: 20_000 });
    await boton(page, /^Ahora/).click();
    await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
      "Regresó a la unidad",
    );
    await foto(page, n("14-regreso-hecho"));
    // Historial en la ficha (Más).
    await abrir(page, `/censo?paciente=${fuera.estanciaId}`);
    await page.getByRole("button", { name: "Abrir todo" }).first().click();
    await page
      .getByText(/Salidas de la unidad · 1/)
      .first()
      .scrollIntoViewIfNeeded();
    await foto(page, n("15-ficha-historial"));

    // Entrega de guardia: la sección "Fuera de la unidad" (portada, el de más de 8 h y uno que
    // salió y regresó en la guardia).
    await abrir(page, "/hoy/entrega");
    await expect(pregunta(page)).toHaveText(/^Ingresos de la guardia/, { timeout: 20_000 });
    for (let i = 0; i < 40; i++) {
      if (/^Fuera de la unidad/.test((await pregunta(page).textContent()) ?? "")) break;
      await boton(page, "Siguiente").click();
      await page.waitForTimeout(250);
    }
    await expect(pregunta(page)).toHaveText(/^Fuera de la unidad · \d+$/);
    await foto(page, n("16-entrega-portada-fuera"));
    await boton(page, "Siguiente").click();
    await expect(page.getByRole("dialog").locator("article [data-fuera]").first()).toBeVisible();
    await foto(page, n("17-entrega-paciente-fuera"));
    for (let i = 0; i < 6; i++) {
      if (await page.getByRole("dialog").locator("article [data-regreso]").first().isVisible())
        break;
      await boton(page, "Siguiente").click();
      await page.waitForTimeout(400);
    }
    await expect(page.getByRole("dialog").locator("article [data-regreso]").first()).toBeVisible();
    await foto(page, n("18-entrega-salio-y-regreso"));
    await ctx.close();
  });
}
