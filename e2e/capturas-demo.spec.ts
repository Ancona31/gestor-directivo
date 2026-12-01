import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, test, webkit, type Browser, type Page } from "@playwright/test";
import { entrarJefeSemilla } from "./apoyo/semilla";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Demo de staging (supabase/demo/): capturas del censo, Hoy en el piso, el tablero del jefe y la
 * entrega de guardia con la demo sembrada en un Supabase LOCAL «estilo staging»
 * (`scripts/demo.sh simular` + `scripts/demo.sh sembrar` contra ese Supabase). 1440 px en Chromium
 * y 390 px en WebKit (iPhone 15), claro y oscuro. Solo con CAPTURAS_DEMO=1.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_DEMO,
  "Solo con CAPTURAS_DEMO=1 y la demo sembrada",
);
test.setTimeout(900_000);

const RAIZ = resolve("docs/capturas/f1-siembra-demo");
const MEDICO = "Dr. Ernesto Baeza Novelo";
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";

type Tema = "light" | "dark";

async function contexto(navegador: Browser, ancho: number, tema: Tema) {
  const telefono = ancho < 600;
  return navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
}

async function foto(page: Page, nombre: string, completa = false) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1500);
  await page.screenshot({
    path: `${RAIZ}/${nombre}.jpg`,
    type: "jpeg",
    quality: 78,
    fullPage: completa,
  });
}

/** Avanza el embudo de la entrega, una foto por portada de sección, hasta «¿Quién recibe?». */
async function entrega(page: Page, sufijo: string) {
  const actual = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
  await actual.locator("[data-pregunta]").first().waitFor({ timeout: 60_000 });
  await foto(page, `${sufijo}-entrega-1-inicio`);
  const vistas = new Set<string>();
  let n = 2;
  for (let i = 0; i < 80; i++) {
    const pregunta = ((await actual.locator("[data-pregunta]").first().textContent()) ?? "").trim();
    if (pregunta === "¿Quién recibe la guardia?") {
      await foto(page, `${sufijo}-entrega-${n}-quien-recibe`);
      return;
    }
    const seccion = /fuera de la unidad|posoperados|ingresos|egresos detenidos|prealtas|alta/i.exec(
      pregunta,
    )?.[0];
    if (seccion && !vistas.has(seccion.toLowerCase()) && n < 9) {
      vistas.add(seccion.toLowerCase());
      await foto(page, `${sufijo}-entrega-${n++}`);
    }
    await actual.getByRole("button", { name: "Siguiente" }).first().click();
    await page.waitForTimeout(150);
  }
}

async function serie(navegador: Browser, ancho: number, tema: Tema, servicio: string) {
  const sufijo = `${ancho}-${tema === "light" ? "claro" : "oscuro"}`;
  const ctx = await contexto(navegador, ancho, tema);
  const jefe = await entrarJefeSemilla(ctx, servicio);
  await jefe.goto("/jefatura");
  // El tablero lee censo, Hoy, programación y antiguos a la vez; con la máquina cargada la primera
  // lectura puede pasar del tope de 8 s de PostgREST (ver el reporte). Se anota y se reintenta.
  for (let i = 0; i < 3; i++) {
    const error = jefe.getByText("No se pudo cargar el tablero", { exact: false });
    await jefe.waitForLoadState("networkidle").catch(() => {});
    if (!(await error.isVisible().catch(() => false))) break;
    console.log(`[capturas-demo] ${sufijo}: el tablero no cargó (intento ${i + 1}); se reintenta`);
    await foto(jefe, `${sufijo}-tablero-no-cargo-${i + 1}`);
    await jefe.reload();
  }
  await foto(jefe, `${sufijo}-tablero`);
  await foto(jefe, `${sufijo}-tablero-completo`, true);
  await ctx.close();

  const ctxMedico = await contexto(navegador, ancho, tema);
  const medico = await ctxMedico.newPage();
  await medico.goto(`/e/${await crearEnlacePersona(servicio, MEDICO)}`);
  await medico.waitForURL(/\/hoy$/);
  await foto(medico, `${sufijo}-hoy-en-el-piso`);
  await foto(medico, `${sufijo}-hoy-en-el-piso-completo`, true);
  await medico.goto("/censo");
  await foto(medico, `${sufijo}-censo`);
  await foto(medico, `${sufijo}-censo-completo`, true);
  await medico.goto("/hoy/entrega");
  await entrega(medico, sufijo);
  await ctxMedico.close();
}

test("capturas de la demo de staging", async ({ browser }) => {
  const servicio = psql("select id from public.servicios");
  // Solo en el Supabase local: el jefe de la instalación simulada entra sin passkey.
  psql(`update public.personal set requiere_segundo_factor = false where tipo = 'jefe'`);
  for (const tema of ["light", "dark"] as Tema[]) await serie(browser, 1440, tema, servicio);
  const wk = await webkit.launch({ executablePath: process.env.CI ? undefined : WEBKIT_LOCAL });
  for (const tema of ["light", "dark"] as Tema[]) await serie(wk, 390, tema, servicio);
  await wk.close();
});
