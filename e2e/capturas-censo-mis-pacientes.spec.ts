import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, devices, test, type Browser, type Page } from "@playwright/test";
import { esperarHidratacion } from "./apoyo/reposo";
import { crearEnlacePersona, haySupabase, ipDePrueba, psql } from "./apoyo/supabase";

/**
 * Capturas de e4 (entrevista del 2 dic, puntos 17–19): censo de fábrica, «Mis pacientes», chips
 * del teléfono, buscar, impreso con una columna colapsada y el pendiente que pide el médico de
 * base (diálogo con asignación y la leyenda «Solicitado por» / «Para ti»). 1280 y 390 px, modo
 * claro, con la demo de datos ficticios sembrada (`scripts/demo.sh simular` y `sembrar`). Solo con
 * CAPTURAS_E4=1. Van a docs/capturas/e4-censo-mis-pacientes/.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_E4, "Solo con CAPTURAS_E4=1 y la demo sembrada");
test.describe.configure({ mode: "serial" });
test.setTimeout(600_000);

const RAIZ = resolve("docs/capturas/e4-censo-mis-pacientes");
const SHELL_LOCAL = "/opt/pw-browsers/chromium_headless_shell";
const MEDICA = "Dra. Lucía Cámara Peniche";
const RESIDENTE = "Sofía Dzul Canul";

function servicioDemo(): string {
  return psql(
    `select s.id from public.servicios s join public.personal p on p.servicio_id = s.id
      where p.tipo = 'jefe' and s.nombre = 'Traumatología y Ortopedia' limit 1`,
  );
}

async function foto(page: Page, nombre: string, completa = false) {
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png`, fullPage: completa });
}

async function lanzar() {
  return chromium.launch({ executablePath: !process.env.CI ? SHELL_LOCAL : undefined });
}

async function entrar(navegador: Browser, ancho: number, persona: string) {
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
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`/e/${await crearEnlacePersona(servicioDemo(), persona)}`);
  await page.waitForURL(/\/(hoy|inicio)$/, { timeout: 30_000 });
  await page.goto("/censo");
  if (telefono) await esperarHidratacion(page.locator("[data-chips-rapidos]:visible"));
  else await esperarHidratacion(page.getByRole("button", { name: "Columnas", exact: true }));
  return { ctx, page };
}

function guardarImpreso(pdf: Buffer, nombre: string): string {
  const dir = mkdtempSync(join(tmpdir(), "censo-e4-"));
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

test.beforeAll(() => {
  const s = servicioDemo();
  // Sin vistas ni pedidos de corridas anteriores.
  psql(
    `update public.vistas_de_censo set vista = null, pestana = 'oficial' where servicio_id = '${s}'`,
  );
});

test("escritorio 1280: censo de fábrica, «Mis pacientes» e impreso con columna colapsada", async () => {
  const navegador = await lanzar();
  const r = await entrar(navegador, 1280, RESIDENTE);
  await r.page.getByRole("table").waitFor();
  await foto(r.page, "escritorio-1280-fabrica");
  // Diagnóstico colapsado (doble clic) e imprimir: lo colapsado no sale en el papel.
  await r.page.locator('thead th[data-columna="diagnostico"] button').first().dblclick();
  await foto(r.page, "escritorio-1280-diagnostico-colapsado");
  const [peticion] = await Promise.all([
    r.page.waitForRequest((q) => q.url().endsWith("/api/censo/impreso") && q.method() === "POST"),
    r.page.getByRole("button", { name: "Imprimir censo" }).click(),
  ]);
  const pdf = await r.page.request.post("/api/censo/impreso", { data: peticion.postDataJSON() });
  guardarImpreso(await pdf.body(), "impreso-diagnostico-colapsado");
  await r.ctx.close();

  const m = await entrar(navegador, 1280, MEDICA);
  await m.page.locator("[data-aviso-filtro]:visible").first().waitFor();
  await foto(m.page, "escritorio-1280-mis-pacientes");
  await m.ctx.close();
  await navegador.close();
});

test("teléfono 390: chips, buscar y «Mis pacientes»", async () => {
  const navegador = await lanzar();
  const r = await entrar(navegador, 390, RESIDENTE);
  await foto(r.page, "telefono-390-chips");
  await r.page.getByRole("searchbox").fill("Pech");
  await foto(r.page, "telefono-390-buscando");
  await r.ctx.close();
  const m = await entrar(navegador, 390, MEDICA);
  await m.page.locator("[data-aviso-filtro]:visible").first().waitFor();
  await foto(m.page, "telefono-390-mis-pacientes");
  await m.ctx.close();
  await navegador.close();
});

test("el médico de base pide un pendiente y lo asigna; el residente lo ve «para ti»", async () => {
  const navegador = await lanzar();
  const m = await entrar(navegador, 1280, MEDICA);
  const fila = m.page.getByRole("table").locator("tbody tr[data-clave]").first();
  await fila.locator('td[data-columna="diagnostico"]').click();
  const ficha = m.page.locator("dialog[data-tarjeta-paciente]");
  await ficha.getByRole("button", { name: "Agregar pendiente" }).click();
  const dialogo = m.page.getByRole("dialog", { name: "Agregar pendiente" });
  await dialogo.locator('[data-renglon="para"] > button').click();
  const para = dialogo.getByRole("radiogroup", { name: "Asignar a un residente" });
  const residente = para.getByRole("radio").nth(1);
  await residente.waitFor();
  const nombreResidente = ((await residente.getAttribute("title")) ?? "").split(" · ")[0];
  await residente.click();
  await foto(m.page, "escritorio-1280-pedir-pendiente-dialogo");
  const elegido = await dialogo
    .getByRole("group", { name: "Pendientes rápidos" })
    .getByRole("button")
    .first()
    .textContent();
  await dialogo
    .getByRole("group", { name: "Pendientes rápidos" })
    .getByRole("button")
    .first()
    .click();
  await dialogo.waitFor({ state: "hidden" });
  const leyenda = ficha.getByText(/Solicitado por Dra\. Cámara · para/).last();
  await leyenda.waitFor();
  await leyenda.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await foto(m.page, "escritorio-1280-pendiente-solicitado");
  await m.ctx.close();

  // El residente asignado, en su teléfono: la lista no lleva el texto de los pendientes; se abre
  // la ficha del paciente («Para ti · lo pidió Dra. Cámara»).
  const r = await entrar(navegador, 390, nombreResidente);
  const id = psql(
    `select a.estancia_id from public.pendiente_asignaciones a
      where a.servicio_id = '${servicioDemo()}' and a.retirada_en is null
      order by a.asignada_en desc limit 1`,
  );
  await r.page.goto(`/censo?paciente=${id}`);
  const paraTi = r.page.locator(":text('Para ti · lo pidió Dra. Cámara'):visible").first();
  await paraTi.waitFor();
  await paraTi.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await foto(r.page, "telefono-390-para-ti");
  if (!elegido) throw new Error("sin pendiente rápido");
  await r.ctx.close();
  await navegador.close();
});
