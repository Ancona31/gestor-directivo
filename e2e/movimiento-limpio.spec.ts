import { existsSync } from "node:fs";
import {
  expect,
  test,
  webkit,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso } from "./apoyo/censo";
import {
  congelar,
  duracionCongelada,
  esperarAnimaciones,
  irA,
  legibles,
  prepararCongelado,
  soltar,
} from "./apoyo/congelar";
import { enLaEntrega } from "./apoyo/entrega";
import { pacienteEn } from "./apoyo/salidas";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";

/**
 * Salidas limpias (movimiento, 30-nov): al cambiar de paso en un embudo NUNCA hay dos textos
 * legibles encimados ni el botón del pie duplicado. Se pausa el cambio de paso (Web Animations)
 * en muchos instantes y se mide en cada uno la opacidad efectiva de cada pantalla. Caso del
 * video del dueño: entrega de guardia en escritorio, paciente → paciente → atrás (sin portadas,
 * 2 dic); y lo
 * mismo en el teléfono con WebKit y con movimiento reducido. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 180_000 });

const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";
/** Opacidad desde la que un texto se lee (por debajo, apenas una sombra). */
const LEGIBLE = 0.15;
const INSTANTES = [
  0, 8, 16, 25, 33, 42, 50, 58, 67, 75, 83, 100, 117, 133, 150, 183, 217, 267, 333,
];

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const boton = (page: Page, n: string) =>
  page.getByRole("dialog").getByRole("button", { name: n, exact: true }).first();

async function revisarCambio(page: Page, tocar: () => Promise<void>, etiqueta: string) {
  await congelar(page);
  await tocar();
  await esperarAnimaciones(page);
  // Desde el primer cuadro del cambio: el foco ya está en la pantalla que entra (lo tecleado
  // llega ahí) y la que sale es inert (ni foco ni toques).
  const estado = await page.evaluate(() => {
    const d = document.querySelector("dialog[open]")!;
    const entra = d.querySelector("[data-paso]:not([data-saliente]):not([data-pie])");
    const sale = d.querySelector<HTMLElement>("[data-saliente]");
    return {
      foco: Boolean(entra?.contains(document.activeElement)),
      saleInerte: sale ? sale.inert : true,
    };
  });
  expect(estado, `${etiqueta}: foco y salida inerte al empezar`).toEqual({
    foco: true,
    saleInerte: true,
  });
  const duracion = await duracionCongelada(page);
  for (const ms of [...INSTANTES.filter((t) => t < duracion), duracion]) {
    await irA(page, ms);
    const { pantallas, botones } = await legibles(page, "Siguiente");
    const visibles = pantallas.filter((p) => p.opacidad >= LEGIBLE && p.visibleAncho > 40);
    expect(
      visibles.length,
      `${etiqueta} a ${ms} ms: ${JSON.stringify(pantallas)}`,
    ).toBeLessThanOrEqual(1);
    expect(botones, `${etiqueta} a ${ms} ms: «Siguiente» duplicado`).toBeLessThanOrEqual(1);
  }
  await soltar(page);
  await expect(page.getByRole("dialog").locator("[data-saliente]")).toHaveCount(0);
}

async function entrega(ctx: BrowserContext) {
  const page = await ctx.newPage();
  const s = await sembrarCensoIngreso();
  for (const [i, nombre] of ["Paciente Prueba Limpio Uno", "Paciente Prueba Limpio Dos"].entries())
    // En la guardia que se entrega (0331), a cualquier hora en que corra la prueba.
    await pacienteEn(s, {
      nombre: `${nombre} ${s.sufijo}`,
      cama: `31${i}-A`,
      ingresoEn: enLaEntrega(s.servicioId, 20 - i),
    });
  await entrarComoResidente(page, s);
  await page.goto("/hoy/entrega");
  // Sin portadas (2 dic): la entrega abre en el primer paciente.
  await expect(actual(page).locator("article")).toBeVisible({ timeout: 30_000 });
  // Hidratado y con la presentación terminada.
  await expect(boton(page, "Siguiente")).toBeEnabled();
  await page.waitForTimeout(800);
  await revisarCambio(page, () => boton(page, "Siguiente").click(), "paciente → paciente");
  await expect(actual(page).locator("article")).toBeVisible();
  await revisarCambio(page, () => boton(page, "Siguiente").click(), "paciente → revisión");
  await revisarCambio(page, () => boton(page, "Atrás").click(), "atrás");
  return page;
}

test("entrega de guardia en escritorio (2×): nunca dos textos ni el pie duplicado", async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    viewport: { width: 1728, height: 1117 },
    deviceScaleFactor: 2,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  await prepararCongelado(ctx);
  await entrega(ctx);
  await ctx.close();
});

test("con movimiento reducido: solo fundido, tampoco se enciman", async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    reducedMotion: "reduce",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  await prepararCongelado(ctx);
  const page = await entrega(ctx);
  // Sin desplazamiento: la pantalla nueva no se mueve de lado.
  expect(
    await actual(page)
      .first()
      .evaluate((n) => getComputedStyle(n).transform),
  ).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  await ctx.close();
});

test("teléfono con WebKit (3×): nunca dos textos ni el pie duplicado", async ({ baseURL }) => {
  test.skip(process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
  let navegador: Browser | null = null;
  try {
    navegador = await webkit.launch({
      // Con su propio ejecutable: el proyecto fija el de Chromium para todos los launch().
      executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : webkit.executablePath(),
    });
  } catch {
    test.skip(true, "WebKit no está instalado (npx playwright install webkit)");
    return;
  }
  const ctx = await navegador.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  await prepararCongelado(ctx);
  await entrega(ctx);
  await navegador.close();
});
