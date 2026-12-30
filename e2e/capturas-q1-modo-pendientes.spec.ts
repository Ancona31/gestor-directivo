import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { test, type Browser, type Page } from "@playwright/test";
import { recibeToques } from "./apoyo/reposo";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Modo pendientes (q1): capturas a 390 (teléfono) y 1280 (escritorio) con la demo sembrada en un
 * Supabase LOCAL «estilo staging» (`scripts/demo.sh simular` + `sembrar`). Dos residentes de la
 * guardia de hoy: uno en la computadora toma su tanda y el otro la ve en «El equipo». Además deja
 * el texto de «Ver todos» para la tabla del orden del reporte. Solo con CAPTURAS_Q1=1.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_Q1, "Solo con CAPTURAS_Q1=1 y la demo sembrada");
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/q1-modo-pendientes");
const VALERIA = "Valeria Chi Puc";
const RICARDO = "Ricardo May Couoh";

async function entrar(
  navegador: Browser,
  servicio: string,
  nombre: string,
  ancho: number,
  tema: "light" | "dark" = "light",
) {
  const telefono = ancho < 600;
  const ctx = await navegador.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: ancho, height: 860 },
    deviceScaleFactor: telefono ? 2 : 1,
    colorScheme: tema,
    hasTouch: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  await page.goto(`/e/${await crearEnlacePersona(servicio, nombre)}`);
  await page.waitForURL(/\/(hoy|inicio)$/);
  await sinAviso(page);
  return page;
}

/** El aviso de prioritarios del marco («Enterado») no tapa la foto. */
async function sinAviso(page: Page) {
  await page.waitForTimeout(800);
  const enterado = page.getByRole("button", { name: "Enterado" });
  if (await enterado.isVisible().catch(() => false)) {
    await enterado.click();
    await enterado.waitFor({ state: "hidden" }).catch(() => {});
  }
}

async function foto(page: Page, nombre: string, completa = false) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(900);
  await page.screenshot({
    path: `${RAIZ}/${nombre}.jpg`,
    type: "jpeg",
    quality: 80,
    fullPage: completa,
  });
}

test("capturas del modo pendientes con la demo", async ({ browser }) => {
  const servicio = psql("select id from public.servicios order by creado_en limit 1");

  // Antes de que nadie tome nada: el orden que propone el modo (texto de «Ver todos»).
  const v = await entrar(browser, servicio, VALERIA, 390);
  // La demo trae prioritarios del jefe: el modo se interrumpe con ellos (la primera foto). Luego,
  // solo en esta base local de capturas, se retiran para ver el modo con el resto del piso.
  const activos = psql(
    "select count(*) from public.pendiente_prioridades where retirada_en is null",
  );
  if (activos !== "0") {
    await v.goto("/pendientes?vista=modo");
    await sinAviso(v);
    await v.locator("[data-modo-prioritario]").waitFor();
    await foto(v, "390-0-prioritario-interrumpe");
  }
  psql(`update public.pendiente_prioridades set retirada_en = now(), retirada_por = marcada_por
         where retirada_en is null`);
  await v.goto("/hoy");
  await sinAviso(v);
  await foto(v, "390-1-resumen-puerta");
  await v.goto("/pendientes?vista=modo");
  await sinAviso(v);
  const t = v.locator("[data-modo-telefono]");
  await t.locator("[data-propuesta]").waitFor();
  await foto(v, "390-2-propuesta");
  await t.locator("[data-ver-todos]").first().click();
  const hoja = v.locator("[data-hoja-todos]");
  await hoja.waitFor();
  await foto(v, "390-3-ver-todos");
  writeFileSync(
    resolve(process.env.ORDEN_SALIDA ?? "test-results/q1-orden.txt"),
    (await hoja.innerText()) +
      "\n\n--- propuesta ---\n" +
      (await t.locator("[data-propuesta]").innerText()),
  );
  await v.keyboard.press("Escape");
  await hoja.waitFor({ state: "hidden" }).catch(() => {});

  // Ricardo, en la computadora, toma su tanda: la mesa.
  const r = await entrar(browser, servicio, RICARDO, 1280);
  await r.goto("/pendientes?vista=modo");
  await sinAviso(r);
  const e = r.locator("[data-modo-escritorio]");
  await e.locator("[data-caja=mio]").waitFor();
  await foto(r, "1280-1-mesa-propuesta");
  await e.locator("[data-empezar]").first().click();
  await e.locator("[data-caja=mio]").getByText("Lo mío, en curso").waitFor();
  await foto(r, "1280-2-mesa-en-curso");

  // Valeria, en el teléfono, ya no ve lo de Ricardo y lo ve en «El equipo».
  await v.reload();
  await t.locator("[data-propuesta]").waitFor();
  await v.waitForTimeout(1500);
  await foto(v, "390-4-propuesta-con-companero");
  await t.locator("[data-empezar]").click();
  await t.locator("[data-tarea]").waitFor();
  await foto(v, "390-5-tarea");
  await recibeToques(v);
  await t.locator("[data-no-ahora]").click();
  await v.locator("[data-hoja-no-ahora]").waitFor();
  await foto(v, "390-6-no-ahora");
  await v.keyboard.press("Escape");

  // Ricardo ve a Valeria en su mesa (sondeo ~8 s).
  await r.waitForTimeout(10_000);
  await foto(r, "1280-3-mesa-equipo");

  // Oscuro, en el teléfono.
  const o = await entrar(browser, servicio, "Karla Itzel Kú Mena", 390, "dark");
  await o.goto("/pendientes?vista=modo");
  await sinAviso(o);
  await o.locator("[data-modo-telefono] [data-propuesta]").waitFor();
  await foto(o, "390-7-propuesta-oscuro");
});
