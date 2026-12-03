import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { congelar, esperarAnimaciones, irA, prepararCongelado, soltar } from "./apoyo/congelar";
import { pacienteEn } from "./apoyo/salidas";
import { haySupabase, ipDePrueba } from "./apoyo/supabase";

/**
 * Capturas de docs/capturas/f1-movimiento-limpio (no es prueba de regresión): tiras de cuadros
 * de tres transiciones, congeladas con la Web Animations API en los mismos instantes, y los tres
 * niveles de efectos. Solo con CAPTURAS_MOVIMIENTO=<etapa> ("antes" o "despues"); los cuadros
 * sueltos van a CAPTURAS_TMP y scripts de la etapa los juntan en tiras. Datos ficticios.
 */
const ETAPA = process.env.CAPTURAS_MOVIMIENTO;
test.skip(!haySupabase || !ETAPA, "Solo con CAPTURAS_MOVIMIENTO=<etapa> y Supabase local");
test.describe.configure({ timeout: 300_000 });

const RAIZ = resolve("docs/capturas/f1-movimiento-limpio");
const TMP = process.env.CAPTURAS_TMP ?? resolve("test-results/capturas-movimiento");
const INSTANTES = [0, 17, 33, 50, 67, 100, 150, 250];

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const boton = (page: Page, n: string | RegExp) =>
  page.getByRole("dialog").getByRole("button", { name: n }).first();

async function sembrar() {
  const s = await sembrarCensoIngreso();
  for (const [i, nombre] of ["Paciente Prueba Cuadro Uno", "Paciente Prueba Cuadro Dos"].entries())
    await pacienteEn(s, { nombre, cama: `32${i}-A`, pendientes: ["rx_control"] });
  return s;
}

/** Congela el cambio que dispara `tocar` y guarda un cuadro por instante; luego los une. */
async function tira(
  page: Page,
  nombre: string,
  recorte: () => Promise<{ x: number; y: number; width: number; height: number }>,
  tocar: () => Promise<void>,
) {
  mkdirSync(`${TMP}/${nombre}`, { recursive: true });
  const caja = await recorte();
  await congelar(page);
  await tocar();
  await esperarAnimaciones(page, 1);
  const archivos: string[] = [];
  for (const ms of INSTANTES) {
    await irA(page, ms);
    const f = `${TMP}/${nombre}/${String(ms).padStart(3, "0")}.png`;
    await page.screenshot({ path: f, clip: caja });
    archivos.push(f);
  }
  await soltar(page);
  mkdirSync(RAIZ, { recursive: true });
  execFileSync("python3", [
    "-I",
    resolve("scripts/tira-cuadros.py"),
    `${RAIZ}/${nombre}-${ETAPA}.jpg`,
    `${nombre} · ${ETAPA}`,
    ...INSTANTES.map((ms, i) => `${ms} ms=${archivos[i]}`),
  ]);
}

async function contexto(
  browser: import("@playwright/test").Browser,
  o: { ancho: number; alto: number; escala: number; tema: "light" | "dark"; telefono?: boolean },
): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    viewport: { width: o.ancho, height: o.alto },
    deviceScaleFactor: o.escala,
    isMobile: o.telefono,
    hasTouch: o.telefono,
    colorScheme: o.tema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  await prepararCongelado(ctx);
  return ctx;
}

const panel = (page: Page) => async () => {
  const b = await page
    .getByRole("dialog")
    .locator("[data-paso]")
    .first()
    .evaluate((n) => {
      // El panel del embudo: el primer ancestro con esquina redondeada (o el diálogo).
      let el: HTMLElement | null = n as HTMLElement;
      while (el && !el.className.includes("esquina-continua")) el = el.parentElement;
      const r = (el ?? (n as HTMLElement)).getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
  return {
    x: Math.max(0, b.x - 8),
    y: Math.max(0, b.y - 8),
    width: b.width + 16,
    height: b.height + 16,
  };
};

test("tiras de cuadros", async ({ browser }) => {
  const s: ServicioCenso = await sembrar();

  // 1. Entrega de guardia, escritorio retina, claro: portada → primer paciente (el del video).
  {
    const ctx = await contexto(browser, { ancho: 1728, alto: 1117, escala: 2, tema: "light" });
    const page = await ctx.newPage();
    await entrarComoResidente(page, s);
    await page.goto("/hoy/entrega");
    await expect(pregunta(page)).toHaveText(/^Ingresos de la guardia/, { timeout: 30_000 });
    await expect(boton(page, "Siguiente")).toBeEnabled();
    await page.waitForTimeout(900);
    await tira(page, "entrega-portada-paciente", panel(page), () =>
      boton(page, "Siguiente").click(),
    );
    await ctx.close();
  }

  // 2. Ingreso, escritorio retina, oscuro: del NSS al agregado (dos pasos con campo).
  {
    const ctx = await contexto(browser, { ancho: 1728, alto: 1117, escala: 2, tema: "dark" });
    const page = await ctx.newPage();
    await entrarComoResidente(page, s);
    await page.goto("/censo/ingresar?via=urgencias");
    await expect(pregunta(page)).toHaveText("Número de seguridad social", { timeout: 30_000 });
    await page.getByRole("dialog").getByLabel("NSS").fill("9912345678");
    await expect(boton(page, "Continuar")).toBeEnabled();
    await page.waitForTimeout(900);
    await tira(page, "ingreso-paso-oscuro", panel(page), () => boton(page, "Continuar").click());
    await ctx.close();
  }

  // 3. Entrega en el teléfono (3×): portada → paciente → atrás (dirección contraria).
  {
    const ctx = await contexto(browser, {
      ancho: 390,
      alto: 844,
      escala: 3,
      tema: "light",
      telefono: true,
    });
    const page = await ctx.newPage();
    await entrarComoResidente(page, s);
    await page.goto("/hoy/entrega");
    await expect(pregunta(page)).toHaveText(/^Ingresos de la guardia/, { timeout: 30_000 });
    await expect(boton(page, "Siguiente")).toBeEnabled();
    await page.waitForTimeout(900);
    await boton(page, "Siguiente").click();
    await expect(actual(page).locator("article")).toBeVisible();
    await page.waitForTimeout(900);
    await tira(
      page,
      "telefono-atras",
      async () => ({ x: 0, y: 0, width: 390, height: 844 }),
      () => boton(page, "Atrás").click(),
    );
    await ctx.close();
  }
});

/** Los tres niveles de efectos sobre la misma escena (entrega abierta sobre Hoy). */
test("niveles de efectos", async ({ browser }) => {
  test.skip(ETAPA !== "despues", "solo después");
  const s = await sembrar();
  const dir = `${RAIZ}/niveles`;
  mkdirSync(dir, { recursive: true });
  for (const tema of ["light", "dark"] as const)
    for (const color of ["actual", "verde"] as const)
      for (const nivel of ["completo", "ligero", "minimo"] as const) {
        const ctx = await contexto(browser, { ancho: 1440, alto: 900, escala: 1, tema });
        await ctx.addInitScript((n) => {
          try {
            localStorage.setItem("gd_efectos", n);
          } catch {
            /* sin almacenamiento */
          }
        }, nivel);
        const page = await ctx.newPage();
        await entrarComoResidente(page, s);
        await page.goto("/hoy/entrega");
        await expect(pregunta(page)).toHaveText(/^Ingresos de la guardia/, { timeout: 30_000 });
        await page.evaluate((c) => document.documentElement.setAttribute("data-tema", c), color);
        await expect(page.locator("html")).toHaveAttribute("data-efectos", nivel);
        await page.waitForTimeout(1200);
        await page.screenshot({
          path: `${dir}/${nivel}-${color}-${tema === "light" ? "claro" : "oscuro"}.jpg`,
          type: "jpeg",
          quality: 80,
        });
        await ctx.close();
      }
});
