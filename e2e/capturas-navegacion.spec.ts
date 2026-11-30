import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, webkit, type Browser, type Page } from "@playwright/test";
import { entrarJefeSemilla } from "./apoyo/semilla";
import { ampliarDispositivos, crearEnlacePersona, haySupabase, ipDePrueba } from "./apoyo/supabase";

/**
 * Navegación por bloques (f1-navegacion-bloques): capturas de la app con la semilla local
 * (`npm run supabase:semilla`) junto a la escena equivalente de la maqueta aprobada
 * docs/maquetas/navegacion-bloques.html, y una imagen lado a lado de cada par.
 * Solo con CAPTURAS_NAVEGACION=1. Escritorio en Chromium a 1440 px; teléfono en WebKit (390 px).
 */
test.skip(
  !haySupabase || !process.env.CAPTURAS_NAVEGACION,
  "Solo con CAPTURAS_NAVEGACION=1 y la semilla local",
);
test.setTimeout(300_000);

const RAIZ = resolve("docs/capturas/f1-navegacion-bloques");
const SERVICIO = "5e3d0000-0000-4000-8000-000000000101"; // semilla local (supabase/seed)
const RESIDENTE = "Residente Prueba Uno";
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

function ruta(carpeta: string, nombre: string) {
  mkdirSync(`${RAIZ}/${carpeta}`, { recursive: true });
  return `${RAIZ}/${carpeta}/${nombre}.jpg`;
}

async function foto(page: Page, carpeta: string, nombre: string, selector?: string) {
  await page.waitForTimeout(900);
  const destino = ruta(carpeta, nombre);
  if (selector)
    await page.locator(selector).first().screenshot({ path: destino, type: "jpeg", quality: 78 });
  else await page.screenshot({ path: destino, type: "jpeg", quality: 78 });
  return destino;
}

/** Une la captura de la app y la de la maqueta en una sola imagen (app a la izquierda). */
async function ladoALado(
  navegador: Browser,
  nombre: string,
  app: string,
  maqueta: string,
  tema: Tema,
) {
  const ctx = await navegador.newContext({
    viewport: { width: 800, height: 600 },
    colorScheme: tema,
  });
  const page = await ctx.newPage();
  const img = (p: string) => `data:image/jpeg;base64,${readFileSync(p).toString("base64")}`;
  await page.setContent(
    `<meta charset="utf-8"><body style="margin:0;padding:16px;display:flex;gap:16px;align-items:flex-start;background:${tema === "dark" ? "#222" : "#ccc"};font:600 14px system-ui;color:${tema === "dark" ? "#eee" : "#222"}">
      <figure style="margin:0"><figcaption style="margin:0 0 8px">App</figcaption><img src="${img(app)}"></figure>
      <figure style="margin:0"><figcaption style="margin:0 0 8px">Maqueta</figcaption><img src="${img(maqueta)}"></figure></body>`,
  );
  await page.waitForTimeout(300);
  await page.screenshot({
    path: ruta("lado-a-lado", nombre),
    type: "jpeg",
    quality: 72,
    fullPage: true,
  });
  await ctx.close();
}

async function abrirMaqueta(navegador: Browser, ancho: number, tema: Tema) {
  const ctx = await navegador.newContext({
    viewport: ancho < 600 ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: ancho < 600 ? 2 : 1,
    colorScheme: tema,
  });
  await ctx.route("http://maqueta.test/**", (r) =>
    r.fulfill({
      contentType: "text/html; charset=utf-8",
      body:
        '<meta charset="utf-8">' +
        readFileSync(resolve("docs/maquetas/navegacion-bloques.html"), "utf8"),
    }),
  );
  const m = await ctx.newPage();
  await m.goto("http://maqueta.test/navegacion-bloques.html");
  return { ctx, m };
}

for (const tema of ["light", "dark"] as const) {
  const t = tema === "light" ? "claro" : "oscuro";

  test(`navegación 1440 ${t}`, async ({ browser }) => {
    ampliarDispositivos(SERVICIO);
    const ctxJefe = await contexto(browser, 1440, tema);
    const jefe = await entrarJefeSemilla(ctxJefe, SERVICIO);
    const app: Record<string, string> = {};
    for (const [n, r] of [
      ["tablero", "/jefatura"],
      ["piso", "/hoy"],
      ["configuracion", "/jefatura/configuracion"],
      ["censo", "/censo"],
    ] as const) {
      await jefe.goto(r);
      await jefe.waitForLoadState("networkidle");
      app[n] = await foto(jefe, "app", `1440-${t}-${n}`);
    }
    await ctxJefe.close();

    const ctx = await contexto(browser, 1440, tema);
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePersona(SERVICIO, RESIDENTE)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    await page.waitForLoadState("networkidle");
    await foto(page, "app", `1440-${t}-medico-hoy`);
    await ctx.close();

    const { ctx: ctxM, m } = await abrirMaqueta(browser, 1440, tema);
    for (const [n, escena] of [
      ["tablero", "Tablero del servicio"],
      ["piso", "Bloque Piso"],
      ["configuracion", "Configuración"],
    ] as const) {
      await m.getByRole("tab", { name: escena }).click();
      const maqueta = await foto(m, "maqueta", `1440-${t}-${n}`, ".mac");
      await ladoALado(browser, `1440-${t}-${n}`, app[n], maqueta, tema);
    }
    await ctxM.close();
  });

  test(`navegación 390 ${t}`, async () => {
    const navegador = await webkit.launch({
      executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined,
    });
    ampliarDispositivos(SERVICIO);
    const ctx = await contexto(navegador, 390, tema);
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePersona(SERVICIO, RESIDENTE)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/);
    await page.waitForLoadState("networkidle");
    const medico = await foto(page, "app", `390-${t}-medico-hoy`);
    await page.goto("/mas");
    await page.waitForLoadState("networkidle");
    await foto(page, "app", `390-${t}-medico-mas`);
    await ctx.close();

    const ctxJefe = await contexto(navegador, 390, tema);
    const jefe = await entrarJefeSemilla(ctxJefe, SERVICIO);
    await jefe.goto("/jefatura");
    await jefe.waitForLoadState("networkidle");
    const tablero = await foto(jefe, "app", `390-${t}-jefe-tablero`);
    await jefe.goto("/hoy");
    await jefe.waitForLoadState("networkidle");
    await jefe.locator("[data-pildora-bloque]:visible").first().click();
    const menu = await foto(jefe, "app", `390-${t}-jefe-menu`);
    await ctxJefe.close();

    const { ctx: ctxM, m } = await abrirMaqueta(navegador, 390, tema);
    await m.getByRole("tab", { name: "Teléfono" }).click();
    await m.waitForTimeout(400);
    const mMedico = await foto(m, "maqueta", `390-${t}-medico-hoy`, ".phone >> nth=0");
    const mMenu = await foto(m, "maqueta", `390-${t}-jefe-menu`, ".phone >> nth=1");
    await m
      .locator(".phone")
      .nth(1)
      .getByRole("menuitem", { name: /Inicio/ })
      .click();
    const mTablero = await foto(m, "maqueta", `390-${t}-jefe-tablero`, ".phone >> nth=1");
    await ctxM.close();

    await ladoALado(navegador, `390-${t}-medico-hoy`, medico, mMedico, tema);
    await ladoALado(navegador, `390-${t}-jefe-menu`, menu, mMenu, tema);
    await ladoALado(navegador, `390-${t}-jefe-tablero`, tablero, mTablero, tema);
    await navegador.close();
  });
}
