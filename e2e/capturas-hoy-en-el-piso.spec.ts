import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { devices, test, type Browser, type Page } from "@playwright/test";
import { relojALas } from "./apoyo/entrega";
import { esperarHidratacion } from "./apoyo/reposo";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Capturas de Hoy en el piso, opción B (e1), con la demo de datos ficticios sembrada en un Supabase
 * LOCAL (`scripts/demo.sh simular` + `sembrar`): 390 px (claro y oscuro), 1024, 1280 y 1440 px, en
 * «día normal» (14:30) y en «ventana de entrega» (06:40), como la maqueta v2. Solo con
 * CAPTURAS_E1_HOY=1. El reloj que se fija es el del navegador (la ventana de entrega se compara en
 * el aparato); lo que calcula la base sigue en la hora real.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_E1_HOY,
  "Solo con CAPTURAS_E1_HOY=1 y la demo sembrada",
);
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/e1-hoy-en-el-piso");

function servicioDemo(): string {
  return psql(
    `select s.id from public.servicios s join public.personal p on p.servicio_id = s.id
      where p.tipo = 'jefe' and s.nombre = 'Traumatología y Ortopedia' order by s.creado_en limit 1`,
  );
}

async function contexto(navegador: Browser, ancho: number, oscuro = false) {
  const telefono = ancho < 600;
  const alto = { 390: 844, 1024: 768, 1280: 800, 1440: 900 }[ancho] ?? 900;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: { width: ancho, height: alto },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: oscuro ? "dark" : "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
}

async function foto(page: Page, nombre: string) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
  await page.screenshot({ path: `${RAIZ}/${nombre}-completa.png`, fullPage: true });
}

/** Un residente de la guardia de hoy (la letra de la guardia despliega quiénes), o el primero. */
async function residenteDeGuardia(page: Page, servicio: string): Promise<string> {
  const cualquiera = psql(
    `select nombre_completo from public.personal where servicio_id = '${servicio}'
      and tipo = 'residente' order by nombre_completo limit 1`,
  );
  await page.goto(`/e/${await crearEnlacePersona(servicio, cualquiera)}`);
  await page.waitForURL(/\/(hoy|inicio)$/);
  await page.goto("/hoy");
  const chip = page.locator("[data-chip-guardia]");
  await esperarHidratacion(chip);
  await chip.click();
  await page.locator("[data-guardia-hoy]").first().waitFor();
  const cubre = page.locator("[data-guardia-hoy] [data-cubre]").first();
  if ((await cubre.count()) === 0) return cualquiera;
  const primero = (await cubre.innerText()).replace(/\s*\(R\d\)\s*$/, "").trim();
  return primero || cualquiera;
}

const ANCHOS = [390, 1024, 1280, 1440] as const;
const medicion: Record<string, Record<string, boolean>> = {};

test.afterAll(() => {
  mkdirSync(RAIZ, { recursive: true });
  writeFileSync(`${RAIZ}/primera-vista.json`, `${JSON.stringify(medicion, null, 2)}\n`);
});

for (const momento of ["normal", "ventana"] as const) {
  test(`Hoy en el piso · ${momento}`, async ({ browser }) => {
    const servicio = servicioDemo();
    const previo = await contexto(browser, 1280);
    const nombre = await residenteDeGuardia(await previo.newPage(), servicio);
    await previo.close();
    for (const [ancho, oscuro] of [
      ...ANCHOS.map((a) => [a, false] as const),
      [390, true] as const,
    ]) {
      const ctx = await contexto(browser, ancho, oscuro);
      const page = await ctx.newPage();
      page.setDefaultTimeout(30_000);
      await relojALas(page, servicio, momento === "normal" ? "14:30" : "06:40");
      await page.goto(`/e/${await crearEnlacePersona(servicio, nombre)}`);
      await page.waitForURL(/\/(hoy|inicio)$/);
      await page.goto("/hoy");
      await page.locator("[data-entrada-pendientes]").waitFor();
      await foto(page, `${ancho}${oscuro ? "-oscuro" : ""}-${momento}`);
      if (!oscuro && ancho >= 1024) {
        // Primera vista: qué bloques tienen su encabezado completo dentro de la ventana, sin desplazar.
        await page.evaluate(() => window.scrollTo(0, 0));
        const alto = page.viewportSize()!.height;
        // Tablero (16 dic): cada bloque con su título (h2) adentro; se nombra por su clave.
        const bloques = await page
          .locator("section[data-bloque-tablero], section[data-seccion]")
          .evaluateAll(
            (ss, a) =>
              ss
                .map((x) => x.querySelector("h2") ?? x)
                .map((h) => ({
                  bloque: h.closest("section")!.getAttribute("data-seccion") ?? h.textContent,
                  dentro: h.getBoundingClientRect().bottom <= (a as number),
                })),
            alto,
          );
        medicion[`${ancho}-${momento}`] = Object.fromEntries(
          bloques.map((b) => [b.bloque, b.dentro]),
        );
      }
      if (ancho === 1280 && momento === "normal") {
        // «y N más» de Requiere atención abre la lista completa.
        const caderas = page.locator('[data-atencion="caderas"]').getByRole("button");
        if (await caderas.count()) {
          await caderas.click();
          await page.getByRole("dialog", { name: /Caderas esperando cirugía/ }).waitFor();
          await page.screenshot({ path: `${RAIZ}/1280-caderas-lista.png` });
          await page.keyboard.press("Escape");
        }
      }
      if (ancho === 390 && !oscuro && momento === "normal") {
        // Buscador: los resultados salen debajo del campo, arriba de la pantalla.
        await page.getByPlaceholder(/Buscar paciente/).fill("chan");
        await page.locator("[data-resultados-busqueda]").waitFor();
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${RAIZ}/390-buscador.png` });
      }
      await ctx.close();
    }
  });
}
