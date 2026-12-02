import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, devices, test, webkit, type Browser, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Capturas de la ronda de correcciones del censo (2 dic, c1): Oficial, «Mi vista» con un filtro
 * activo y el impreso con filtro, a 1280 px (Chromium) y 390 px (WebKit, iPhone 15), modo claro,
 * con la demo de datos ficticios sembrada en el Supabase local (`scripts/demo.sh simular` y
 * `sembrar`). Solo con CAPTURAS_CENSO_VISTAS=1. Van a docs/capturas/c1-censo-correcciones/.
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_CENSO_VISTAS,
  "Solo con CAPTURAS_CENSO_VISTAS=1 y la demo sembrada",
);
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/c1-censo-correcciones");
const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";
const SHELL_LOCAL = "/opt/pw-browsers/chromium_headless_shell";
const MEDICO = "Dr. Ernesto Baeza Novelo";

function servicioDemo(): string {
  return psql(
    `select s.id from public.servicios s join public.personal p on p.servicio_id = s.id
      where p.tipo = 'jefe' and s.nombre = 'Traumatología y Ortopedia' limit 1`,
  );
}

/** Las pestañas son radios nativos dentro de su etiqueta: se toca la etiqueta visible. */
function pestana(page: Page, nombre: "Oficial" | "Mi vista") {
  return page
    .locator("label:visible")
    .filter({ hasText: new RegExp(`^${nombre}$`) })
    .click();
}

async function foto(page: Page, nombre: string, completa = false) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png`, fullPage: completa });
}

async function entrar(navegador: Browser, ancho: number) {
  const telefono = ancho < 600;
  const ctx = await navegador.newContext({
    ...(telefono ? devices["iPhone 15"] : {}),
    baseURL: `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
    viewport: telefono ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const servicio = servicioDemo();
  // Sin vista guardada de corridas anteriores: «Mi vista» arranca como copia de la oficial.
  psql(`update public.vistas_de_censo set vista = null, pestana = 'oficial'
         where servicio_id = '${servicio}'`);
  // Un médico de base de la demo, con su enlace personal (el jefe pide su segundo factor).
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`/e/${await crearEnlacePersona(servicio, MEDICO)}`);
  await page.waitForURL(/\/(hoy|inicio)$/, { timeout: 30_000 });
  await page.goto("/censo");
  return { ctx, page };
}

/** Texto del PDF (pdftotext) para comprobar la leyenda; la primera hoja en PNG para verla. */
function guardarImpreso(pdf: Buffer, nombre: string): string {
  const dir = mkdtempSync(join(tmpdir(), "censo-vistas-"));
  try {
    const archivo = join(dir, "censo.pdf");
    writeFileSync(archivo, pdf);
    execFileSync("pdftoppm", [
      "-r",
      "110",
      "-f",
      "1",
      "-l",
      "1",
      "-png",
      archivo,
      join(RAIZ, nombre),
    ]);
    return execFileSync("pdftotext", ["-layout", archivo, "-"], { encoding: "utf8" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("escritorio 1280: oficial, mi vista con filtro, columna colapsada e impreso", async () => {
  const navegador = await chromium.launch({
    executablePath: !process.env.CI ? SHELL_LOCAL : undefined,
  });
  const { ctx, page } = await entrar(navegador, 1280);
  const tabla = page.getByRole("table");
  await tabla.waitFor();
  await esperarHidratacion(page.getByRole("button", { name: "Columnas", exact: true }));
  await foto(page, "escritorio-1280-oficial");
  // La parte derecha de la tabla: diagnóstico, médico, estado (chips) y pendientes completos.
  const region = page.getByRole("region", { name: /Pacientes del censo/ });
  await region.evaluate((el) => (el.scrollLeft = 1060));
  await foto(page, "escritorio-1280-oficial-derecha");
  await region.evaluate((el) => (el.scrollLeft = 0));

  await pestana(page, "Mi vista");
  // Filtro por médico (casillas): solo el primero de la lista.
  await page.getByRole("button", { name: /Filtrar y ordenar Médico tratante/ }).click();
  const menu = page.getByRole("dialog", { name: /Filtrar y ordenar: Médico tratante/ });
  await menu.getByRole("checkbox", { name: "Todos" }).uncheck();
  await menu.getByRole("checkbox").nth(1).check();
  await page.keyboard.press("Escape");
  // Colapsar «Agregado» con doble clic en su encabezado.
  await page.locator('thead th[data-columna="agregado"] button').first().dblclick();
  await page.locator("[data-aviso-filtro]:visible").first().waitFor();
  await foto(page, "escritorio-1280-mi-vista-filtro");
  await ctx.close();
  await navegador.close();
});

test("impreso con filtro (lo que está en pantalla)", async () => {
  const navegador = await chromium.launch({
    executablePath: !process.env.CI ? SHELL_LOCAL : undefined,
  });
  const { ctx, page } = await entrar(navegador, 1280);
  await page.getByRole("table").waitFor();
  const medico = psql(
    `select p.nombre_completo from public.estancias e join public.personal p on p.id = e.medico_tratante_id
      where e.servicio_id = '${servicioDemo()}' and e.egreso_en is null
      group by 1 order by count(*) desc limit 1`,
  );
  const r = await page.request.post("/api/censo/impreso", {
    data: {
      pestana: "oficial",
      rapidos: { busqueda: "", segmento: "pendientes", estado: null, medico },
      vista: null,
    },
  });
  const texto = guardarImpreso(await r.body(), "impreso-con-filtro");
  if (!/Viendo \d+ de \d+ pacientes/.test(texto)) throw new Error("el impreso no dice el filtro");
  await ctx.close();
  await navegador.close();
});

test("teléfono 390: oficial y mi vista con filtro", async () => {
  const navegador = await webkit.launch({
    executablePath: !process.env.CI ? WEBKIT_LOCAL : undefined,
  });
  const { ctx, page } = await entrar(navegador, 390);
  await page.getByRole("radio", { name: "Oficial" }).waitFor();
  await foto(page, "telefono-390-oficial");
  await pestana(page, "Mi vista");
  await page.getByRole("button", { name: /^Filtros/ }).click();
  await page.getByRole("button", { name: "Días", exact: true }).click();
  await page.getByLabel("Más de").first().fill("7");
  await page.keyboard.press("Escape");
  await page.locator("[data-aviso-filtro]:visible").first().waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await foto(page, "telefono-390-mi-vista-filtro");
  await page.evaluate(() => window.scrollTo(0, 900));
  await foto(page, "telefono-390-mi-vista-filtro-desplazado");
  await ctx.close();
  await navegador.close();
});
