import { existsSync } from "node:fs";
import { devices, expect, test, webkit, type Browser, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import { crearEnlacePersona, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import { sembrarCensoIngreso } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";

/**
 * Encabezado del teléfono (f1-cierre-piso, punto 5): al deslizar, el aviso «Datos de prueba» no se
 * encima con el título. Dos defectos: (1) a media desplazada el título grande pasaba por debajo
 * de una barra todavía transparente (en WebKit, hasta que el título salía del todo); (2) ya
 * colapsado, el título de la barra se encimaba con el aviso (la rejilla 1fr·auto·1fr desbordaba).
 * Se prueba en WebKit (iPhone) y Chromium, en los tres niveles de efectos.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";

async function navegadorDe(nombre: "webkit" | "chromium", browser: Browser) {
  return nombre === "webkit"
    ? webkit.launch({ executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined })
    : browser;
}

const barraDe = (page: Page) =>
  page
    .locator("header")
    .filter({ has: page.locator(".titulo-barra") })
    .first();

/** A dónde está desplazada la página y qué tan opaco es el material de la barra. */
const material = (page: Page) =>
  barraDe(page)
    .locator(".borde-desplazamiento")
    .evaluate((el) => ({ y: window.scrollY, opacidad: Number(getComputedStyle(el).opacity) }));

/** Cajas de la barra: el aviso y el título colapsado. */
async function cajas(page: Page) {
  const barra = barraDe(page);
  // Solo el ícono en el teléfono (decisión del 1 dic): se busca por su nombre accesible.
  const aviso = barra.getByRole("button", { name: "Datos de prueba" });
  const titulo = barra.locator(".titulo-barra");
  return {
    aviso: await aviso.boundingBox(),
    titulo: await titulo.boundingBox(),
  };
}

for (const motor of ["webkit", "chromium"] as const) {
  test(`el aviso «Datos de prueba» no se encima con el título al deslizar (${motor})`, async ({
    browser,
  }) => {
    const s = await sembrarCensoIngreso();
    for (const [i, cama] of ["201", "202", "203", "204", "205", "206"].entries())
      await pacienteEn(s, { nombre: `Paciente Prueba Barra ${i} ${s.sufijo}`, cama });
    const navegador = await navegadorDe(motor, browser);
    const ctx = await navegador.newContext({
      ...(motor === "webkit" ? devices["iPhone 15"] : {}),
      viewport: { width: 390, height: 600 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    for (const nivel of ["completo", "ligero", "minimo"]) {
      await page.evaluate((n) => localStorage.setItem("gd_efectos", n), nivel);
      for (const ruta of ["/hoy", "/censo"]) {
        await page.goto(ruta);
        await page.waitForLoadState("networkidle");
        // Sin animación ligada al desplazamiento, el material lo pone Pantalla ya hidratada, y con
        // la máquina cargada «networkidle» llega antes que la hidratación.
        await esperarHidratacion(barraDe(page).locator(".borde-desplazamiento"));
        // A media desplazada: el título grande pasa bajo la barra, que toma su material sin que
        // haga falta deslizar más (la página sigue a 24 px).
        await page.evaluate(() => window.scrollTo(0, 24));
        await expect
          .poll(
            async () => {
              const { y, opacidad } = await material(page);
              return y === 24 ? opacidad : -1; // -1: la página ya no está a 24 px
            },
            { message: `${ruta} ${nivel}: material de la barra a 24 px` },
          )
          .toBeGreaterThan(0.95);
        // Ya colapsado: el título de la barra queda entre el aviso y los botones, sin encimarse.
        await page.evaluate(() => window.scrollTo(0, 120));
        await page.waitForTimeout(700);
        const { aviso, titulo } = await cajas(page);
        expect(aviso && titulo, `${ruta} ${nivel}: cajas`).toBeTruthy();
        expect(
          titulo!.x,
          `${ruta} ${nivel}: el título empieza después del aviso`,
        ).toBeGreaterThanOrEqual(aviso!.x + aviso!.width - 0.5);
      }
      // El ícono no lleva texto; al tocarlo dice «Datos de prueba».
      const icono = page.locator("[data-aviso-prueba]").first();
      await expect(icono).toHaveText("");
      await icono.click();
      await expect(page.getByRole("status").getByText("Datos de prueba")).toBeVisible();
      await page.keyboard.press("Escape");
    }
    await ctx.close();
    if (navegador !== browser) await navegador.close();
  });
}
