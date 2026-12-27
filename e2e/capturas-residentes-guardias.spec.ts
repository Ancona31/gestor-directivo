import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { devices, test, webkit, type Browser, type Page } from "@playwright/test";
import { entrarJefeSemilla } from "./apoyo/semilla";
import { crearEnlacePersona, haySupabase, ipDePrueba } from "./apoyo/supabase";

/**
 * Residentes aparte y guardias (f1-residentes-guardias): capturas con la semilla local
 * (`npm run supabase:semilla`): las dos plantillas, el alta de residente, Guardias (hoy, rotación,
 * catálogo y calendario) y la entrega con la propuesta del rol. 1440 px en Chromium y 390 px en
 * WebKit (iPhone 15), claro y oscuro. Solo con CAPTURAS_RESIDENTES=1.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_RESIDENTES,
  "Solo con CAPTURAS_RESIDENTES=1 y la semilla local",
);
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/f1-residentes-guardias");
const SERVICIO = "5e3d0000-0000-4000-8000-000000000101"; // semilla local (supabase/seed)
const MEDICO = "Dr. Prueba Uno";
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
  await page.waitForTimeout(1200);
  await page.screenshot({
    path: `${RAIZ}/${nombre}.jpg`,
    type: "jpeg",
    quality: 78,
    fullPage: completa,
  });
}

/** Avanza el embudo de la entrega hasta el último paso ("Guardia D entrega a Guardia A"). */
async function hastaQuienRecibe(page: Page) {
  const actual = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
  for (let i = 0; i < 60; i++) {
    if (/ entrega a Guardia /.test((await actual.locator("[data-pregunta]").textContent()) ?? ""))
      return;
    await actual.getByRole("button", { name: "Siguiente" }).first().click();
    await page.waitForTimeout(120);
  }
}

async function serie(navegador: Browser, ancho: number, tema: Tema) {
  const sufijo = `${ancho}-${tema === "light" ? "claro" : "oscuro"}`;
  const ctx = await contexto(navegador, ancho, tema);
  const jefe = await entrarJefeSemilla(ctx, SERVICIO);

  await jefe.goto("/jefatura/plantilla");
  await foto(jefe, `${sufijo}-plantilla-medicos-de-base`);
  await jefe.goto("/jefatura/residentes");
  await foto(jefe, `${sufijo}-plantilla-residentes`, ancho < 600);

  await jefe.goto("/jefatura/residentes/alta");
  const alta = jefe.getByRole("form", { name: "Alta de residente" });
  await alta.getByRole("textbox").fill("Dra. Residente Nueva Ficticia");
  await foto(jefe, `${sufijo}-alta-residente-1-nombre`);
  await alta.getByRole("button", { name: "Siguiente" }).click();
  await alta.getByRole("heading", { name: "¿Qué grado cursa?" }).waitFor();
  await alta.getByText("R1", { exact: true }).click();
  // En WebKit el clic sintético llega con detail 0 (como el teclado) y no avanza solo.
  const guardia = alta.getByRole("heading", { name: "¿En qué guardia está?" });
  if (!(await guardia.isVisible().catch(() => false))) {
    await jefe.waitForTimeout(800);
    if (!(await guardia.isVisible())) await alta.getByRole("button", { name: "Siguiente" }).click();
  }
  await guardia.waitFor();
  await foto(jefe, `${sufijo}-alta-residente-2-guardia`);

  await jefe.goto("/configuracion/personas/residentes/guardias");
  await foto(jefe, `${sufijo}-guardias`, true);
  await jefe.locator("[data-calendario-guardias]").scrollIntoViewIfNeeded();
  await foto(jefe, `${sufijo}-guardias-calendario`);

  await jefe.goto("/jefatura");
  await foto(jefe, `${sufijo}-tablero`);
  await ctx.close();

  // La entrega desde el teléfono (o escritorio) de un médico de base: propuesta del rol.
  const ctxMedico = await contexto(navegador, ancho, tema);
  const medico = await ctxMedico.newPage();
  await medico.goto(`/e/${await crearEnlacePersona(SERVICIO, MEDICO)}`);
  await medico.waitForURL(/\/hoy$/);
  await foto(medico, `${sufijo}-hoy-en-el-piso`);
  await medico.goto("/hoy/entrega");
  await hastaQuienRecibe(medico);
  await foto(medico, `${sufijo}-entrega-propuesta`);
  await ctxMedico.close();
}

test("capturas de residentes y guardias", async ({ browser }) => {
  for (const tema of ["light", "dark"] as Tema[]) await serie(browser, 1440, tema);
  const wk = await webkit.launch({
    executablePath: process.env.CI ? undefined : WEBKIT_LOCAL,
  });
  for (const tema of ["light", "dark"] as Tema[]) await serie(wk, 390, tema);
  await wk.close();
});
