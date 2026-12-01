import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  chromium,
  devices,
  expect,
  test,
  webkit,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { nssFicticio, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

// Botón «Imprimir» del censo (docs/estado/reportes/f1-censo-impreso.md): un toque genera el PDF
// real del servicio en el servidor con la sesión de quien lo pide. Escritorio (Chromium sin visor de
// PDF —el «headless shell» del CI—, Chromium con visor y WebKit): pestaña nueva con un documento
// propio que trae ese mismo PDF (incrustado si hay visor) y «Descargar»; teléfono (WebKit 390 px): el menú «···» lo entrega (compartir o
// descargar). Se lee el texto con pdftotext (poppler-utils, declarado en ci.yml). Otra unidad no
// obtiene el PDF ajeno. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 120_000 });

const WEBKIT_LOCAL = "/opt/pw-browsers/webkit-2359/pw_run.sh";
// Fuera del CI, los binarios preinstalados del contenedor; en el CI, los de `playwright install`:
// `chromium.launch()` usa el «headless shell» (sin visor de PDF) y `channel: "chromium"`, el
// Chromium completo en modo sin interfaz (con visor).
const SHELL_LOCAL = "/opt/pw-browsers/chromium_headless_shell";
const CHROMIUM_LOCAL = "/opt/pw-browsers/chromium";
const local = (ruta: string) => (!process.env.CI && existsSync(ruta) ? ruta : undefined);

type Motor = "chromium" | "chromium con visor de PDF" | "webkit";

function textoPDF(pdf: Buffer): string {
  expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  const dir = mkdtempSync(join(tmpdir(), "e2e-impreso-"));
  try {
    const archivo = join(dir, "censo.pdf");
    writeFileSync(archivo, pdf);
    // Orden de lectura (sin -layout) y espacios juntos: un nombre largo se parte en su celda.
    return execFileSync("pdftotext", [archivo, "-"], { encoding: "utf8" }).replace(/\s+/g, " ");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Un servicio con `n` pacientes ingresados por su residente (camas 1…n, desordenadas). */
async function servicioConPacientes(n: number) {
  const s = await sembrarCensoIngreso();
  const cliente = await dispositivoDe(s.servicioId, s.residente);
  const nombres: string[] = [];
  for (const i of [...Array(n).keys()].reverse()) {
    const nombre = `Paciente Prueba Impreso ${String(i + 1).padStart(2, "0")} ${s.sufijo}`;
    const { error } = await cliente.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: nombre,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1980OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de radio distal izquierdo",
      p_lado: "izquierdo",
      p_cama: String(i + 1),
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
    nombres.unshift(nombre);
  }
  return { s, nombres };
}

async function lanzar(motor: Motor): Promise<Browser> {
  if (motor === "webkit")
    return webkit.launch({ executablePath: existsSync(WEBKIT_LOCAL) ? WEBKIT_LOCAL : undefined });
  if (motor === "chromium") return chromium.launch({ executablePath: local(SHELL_LOCAL) });
  const completo = local(CHROMIUM_LOCAL);
  return chromium.launch(completo ? { executablePath: completo } : { channel: "chromium" });
}

/** Lo que muestra la pestaña nueva: el título, el PDF que trae (leído desde ella) y si lo incrusta. */
async function pdfDeLaPestana(nueva: Page) {
  const bajar = nueva.getByRole("link", { name: "Descargar" });
  await expect(bajar).toBeVisible({ timeout: 15_000 });
  const href = (await bajar.getAttribute("href")) ?? "";
  expect(href).toMatch(/^blob:/);
  expect(await bajar.getAttribute("download")).toMatch(/^censo-\d{4}-\d{2}-\d{2}\.pdf$/);
  expect(await nueva.title()).toBe(await bajar.getAttribute("download"));
  const visor = await nueva.evaluate(() => navigator.pdfViewerEnabled);
  const marco = nueva.locator('iframe[title="Censo en PDF"]');
  if (visor) {
    await expect(marco).toHaveAttribute("src", href);
    await expect(nueva.getByRole("button", { name: "Imprimir" })).toBeVisible();
  } else {
    await expect(marco).toHaveCount(0);
    await expect(
      nueva.getByText("Este navegador no muestra PDF dentro de la página."),
    ).toBeVisible();
  }
  const bytes = await nueva.evaluate(async (u) => {
    const r = await fetch(u);
    return Array.from(new Uint8Array(await r.arrayBuffer()));
  }, href);
  return { pdf: Buffer.from(bytes), visor };
}

async function entrar(ctx: BrowserContext, s: ServicioCenso): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
  await page.waitForLoadState("load");
  await page.goto("/censo");
  await expect(page.getByRole("heading", { level: 1, name: "Censo" }).first()).toBeVisible();
  return page;
}

function impresionesDe(servicioId: string): number {
  return Number(
    psql(`select count(*) from auditoria.lecturas
           where objeto_tipo = 'censo_impreso' and accion = 'exportar'
             and servicio_id = '${servicioId}' and objeto_id = '${servicioId}'
             and personal_declarado_id is not null`),
  );
}

for (const motor of ["chromium", "chromium con visor de PDF", "webkit"] as const)
  test(`${motor}, escritorio: «Imprimir» abre el PDF real del servicio en una pestaña nueva`, async ({
    baseURL,
  }) => {
    test.skip(motor === "webkit" && process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
    const { s, nombres } = await servicioConPacientes(3);
    const vecino = await servicioConPacientes(1);
    const navegador = await lanzar(motor);
    try {
      const ctx = await navegador.newContext({
        baseURL,
        viewport: { width: 1440, height: 900 },
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        // Lo que pasa por el service worker no lo intercepta page.route (WebKit).
        serviceWorkers: "block",
      });
      const page = await entrar(ctx, s);
      const boton = page.getByRole("button", { name: "Imprimir censo" });
      await esperarHidratacion(boton);
      const antes = impresionesDe(s.servicioId);

      // Los bytes que respondió el servidor se toman al pasar por la red, no con
      // `response.body()`: el Chromium 153 de `playwright install` (el del CI) devuelve un cuerpo
      // VACÍO cuando la página lo leyó con `Response.blob()`, como hace el censo (ver «Nota: el
      // impreso en el CI (2)» en docs/estado/reportes/f1-censo-impreso.md). La ruta solo
      // reenvía la petición tal cual; cuenta además cuántas llegan al servidor.
      const servidos: Buffer[] = [];
      await ctx.route("**/api/censo/impreso", async (ruta) => {
        const delServidor = await ruta.fetch();
        servidos.push(await delServidor.body());
        await ruta.fulfill({ response: delServidor });
      });
      const peticiones: string[] = [];
      ctx.on("request", (q) => {
        if (new URL(q.url()).pathname === "/api/censo/impreso") peticiones.push(q.url());
      });

      const respuesta = page.waitForResponse((r) => r.url().endsWith("/api/censo/impreso"));
      const pestana = ctx.waitForEvent("page");
      await boton.click();
      const nueva = await pestana;
      const r = await respuesta;
      expect(r.status()).toBe(200);
      expect(r.headers()["content-type"]).toBe("application/pdf");
      expect(r.headers()["cache-control"]).toContain("no-store");
      // La pestaña nueva trae ese mismo PDF, haya o no visor de PDF en el navegador.
      const { pdf, visor } = await pdfDeLaPestana(nueva);
      if (motor === "chromium") expect(visor).toBe(false);
      if (motor === "chromium con visor de PDF") expect(visor).toBe(true);
      // Una impresión, una sola petición (ni precarga ni doble invocación) y el PDF de la pestaña
      // es, byte por byte, el que generó el servidor.
      expect(peticiones).toHaveLength(1);
      expect(servidos).toHaveLength(1);
      expect(servidos[0].length).toBeGreaterThan(1000);
      expect(pdf.equals(servidos[0])).toBe(true);
      await expect(page.getByText("No se pudo imprimir el censo")).toHaveCount(0);
      await expect(boton).not.toHaveAttribute("aria-busy", "true");

      const texto = textoPDF(pdf);
      // Todo el servicio, ordenado por cama, con su encabezado y la paginación.
      const posiciones = nombres.map((n) => texto.indexOf(n));
      expect(posiciones.every((p) => p >= 0)).toBe(true);
      expect([...posiciones].sort((a, b) => a - b)).toEqual(posiciones);
      expect(texto).toContain(`Ortopedia E2E ${s.sufijo}`);
      expect(texto).toContain(`Hospital E2E ${s.sufijo}`);
      expect(texto).toContain("S52.5 - Fractura de radio distal izquierdo");
      expect(texto).toMatch(/Hoja 1 de 1/);
      expect(texto).toContain("Argus V1");
      // Nada del servicio vecino.
      expect(texto).not.toContain(vecino.nombres[0]);
      expect(texto).not.toContain(`Ortopedia E2E ${vecino.s.sufijo}`);
      // Quedó en la bitácora, una sola vez: quién (la persona declarada) y cuándo.
      expect(impresionesDe(s.servicioId)).toBe(antes + 1);

      // Atajo de teclado: ⌘P / Ctrl+P imprime el censo, no la página. Otra petición, otro registro.
      const otra = ctx.waitForEvent("page");
      await page.keyboard.press("ControlOrMeta+p");
      const segundo = (await pdfDeLaPestana(await otra)).pdf;
      for (const n of nombres) expect(textoPDF(segundo)).toContain(n);
      expect(peticiones).toHaveLength(2);
      expect(servidos).toHaveLength(2);
      expect(segundo.equals(servidos[1])).toBe(true);
      expect(impresionesDe(s.servicioId)).toBe(antes + 2);

      // Si el servidor falla, el error se ve en el censo y la pestaña vacía no se queda.
      await page.route("**/api/censo/impreso", (ruta) =>
        ruta.fulfill({
          status: 500,
          contentType: "text/plain; charset=utf-8",
          body: "No se pudo generar el censo. Vuelve a intentarlo.",
        }),
      );
      const fallida = ctx.waitForEvent("page");
      await boton.click();
      const vacia = await fallida;
      await expect(page.getByText("No se pudo imprimir el censo")).toBeVisible();
      await expect.poll(() => vacia.isClosed()).toBe(true);
    } finally {
      await navegador.close();
    }
  });

test("WebKit, iPhone 390 px: «Imprimir censo» desde el menú «···» entrega el PDF", async ({
  baseURL,
}) => {
  test.skip(process.env.E2E_WEBKIT === "0", "E2E_WEBKIT=0");
  const { s, nombres } = await servicioConPacientes(2);
  const navegador = await lanzar("webkit");
  try {
    const ctx = await navegador.newContext({
      ...devices["iPhone 13"],
      baseURL,
      acceptDownloads: true,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await entrar(ctx, s);
    const menu = page.getByRole("button", { name: "Opciones del censo" });
    await esperarHidratacion(menu);
    await menu.click();
    const respuesta = page.waitForResponse((r) => r.url().endsWith("/api/censo/impreso"));
    // Este WebKit no tiene hoja de compartir archivos: se descarga (en el iPhone, compartir).
    const descarga = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Imprimir censo" }).click();
    expect((await respuesta).status()).toBe(200);
    const d = await descarga;
    expect(d.suggestedFilename()).toMatch(/^censo-\d{4}-\d{2}-\d{2}\.pdf$/);
    const ruta = await d.path();
    const texto = textoPDF(readFileSync(ruta));
    for (const n of nombres) expect(texto).toContain(n);
    await expect(page.getByText("Censo descargado")).toBeVisible();
  } finally {
    await navegador.close();
  }
});

test("otra unidad no obtiene el PDF ajeno; sin sesión, 401", async ({ request }) => {
  const a = await servicioConPacientes(1);
  const b = await servicioConPacientes(1);
  const navegador = await lanzar("chromium");
  try {
    const ctx = await navegador.newContext({
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      baseURL: test.info().project.use.baseURL,
    });
    await entrar(ctx, b.s);
    // Ni con el id del servicio ajeno en la URL: el servicio sale de la sesión.
    const r = await ctx.request.get(`/api/censo/impreso?servicio=${a.s.servicioId}`);
    expect(r.status()).toBe(200);
    const texto = textoPDF(await r.body());
    expect(texto).toContain(b.nombres[0]);
    expect(texto).not.toContain(a.nombres[0]);
    expect(texto).not.toContain(`Ortopedia E2E ${a.s.sufijo}`);
    expect(impresionesDe(a.s.servicioId)).toBe(0);
  } finally {
    await navegador.close();
  }
  const sinSesion = await request.get("/api/censo/impreso");
  expect(sinSesion.status()).toBe(401);
  expect(sinSesion.headers()["content-type"]).toContain("text/plain");
});
