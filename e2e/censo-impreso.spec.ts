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

// Botón «Imprimir» del censo (entrevista del 2 dic, puntos 34–37; g1): siempre abre un modal (hoja
// en el teléfono) con la vista previa del PDF REAL que genera el servidor con la sesión de quien lo
// pide y las opciones elegidas; un segundo toque lo entrega. Escritorio (Chromium sin visor de PDF
// —el «headless shell» del CI—, Chromium con visor y WebKit): las hojas dibujadas con pdf.js y
// «Imprimir» (diálogo de impresión; t2-impresion); teléfono (WebKit 390 px): el menú «···» abre la
// hoja y «Imprimir» lo entrega (compartir o descargar). Se lee el texto con pdftotext (poppler-utils, declarado en ci.yml). Otra unidad no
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

/** El modal de impresión: la vista previa ya cargada (sin indicador) y su resumen. */
async function modalListo(page: Page) {
  const modal = page.getByRole("dialog", { name: "Imprimir censo" });
  await expect(modal).toBeVisible();
  await expect(modal.locator("[data-vista-previa]")).not.toHaveAttribute("aria-busy", "true", {
    timeout: 30_000,
  });
  await expect(modal.locator("[data-pacientes-impreso]")).toBeVisible();
  return modal;
}

for (const motor of ["chromium", "chromium con visor de PDF", "webkit"] as const)
  test(`${motor}, escritorio: «Imprimir» abre el modal con la vista previa del PDF real; dos toques`, async ({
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
        acceptDownloads: true,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
        // Lo que pasa por el service worker no lo intercepta page.route (WebKit).
        serviceWorkers: "block",
      });
      const page = await entrar(ctx, s);
      const boton = page.getByRole("button", { name: "Imprimir censo" });
      await esperarHidratacion(boton);
      const antes = impresionesDe(s.servicioId);

      // Los bytes que respondió el servidor se toman al pasar por la red, no con
      // `response.body()`: el Chromium de `playwright install` (el del CI) devuelve un cuerpo VACÍO
      // cuando la página lo leyó con `Response.blob()` (ver «Nota: el impreso en el CI (2)» en
      // docs/estado/reportes/f1-censo-impreso.md). La ruta solo reenvía la petición tal cual.
      const servidos: { cuerpo: unknown; pdf: Buffer }[] = [];
      // Las que siguen en camino: una cancelada en el navegador puede terminar en el servidor
      // después (con la máquina cargada); se espera a que no quede ninguna antes de contar.
      let enCamino = 0;
      await ctx.route("**/api/censo/impreso", async (ruta) => {
        enCamino++;
        try {
          const delServidor = await ruta.fetch();
          servidos.push({ cuerpo: ruta.request().postDataJSON(), pdf: await delServidor.body() });
          await ruta.fulfill({ response: delServidor }).catch(() => {});
        } finally {
          enCamino--;
        }
      });

      // Un toque: el modal con la vista previa (una petición) y lo que sale.
      const respuesta = page.waitForResponse((r) => r.url().endsWith("/api/censo/impreso"));
      await boton.click();
      const r = await respuesta;
      expect(r.status()).toBe(200);
      expect(r.headers()["content-type"]).toBe("application/pdf");
      expect(r.headers()["cache-control"]).toContain("no-store");
      expect(r.headers()["x-censo-total"]).toBe("3");
      expect(r.headers()["x-censo-hojas"]).toBe("1");
      const modal = await modalListo(page);
      await expect(modal.locator("[data-pacientes-impreso]")).toHaveText("3 de 3");
      await expect(modal.locator("[data-hojas-impreso]")).toHaveText("1");
      // Abre con el estilo de fábrica (no hay ni del jefe ni propio) y columnas «como en pantalla».
      expect(servidos).toHaveLength(1);
      expect(servidos[0].cuerpo).toMatchObject({
        pestana: "oficial",
        opciones: { estilo: "barra", color: "color", tamano: "compacto", columnas: "pantalla" },
      });
      // Sin filtros en pantalla, el control de filtros no aparece.
      await expect(modal.getByText("Aplicar los filtros de la pantalla")).toHaveCount(0);

      const visor = await page.evaluate(() => navigator.pdfViewerEnabled);
      if (motor === "chromium") expect(visor).toBe(false);
      if (motor === "chromium con visor de PDF") expect(visor).toBe(true);
      // Con o sin visor de PDF, la vista previa son las hojas dibujadas con pdf.js (t2-impresion):
      // nada de <iframe>, y «Imprimir» siempre.
      await expect(modal.locator("iframe")).toHaveCount(0);
      await expect(modal.locator("[data-hoja-previa]")).toHaveCount(1, { timeout: 45_000 });
      await expect(modal.getByRole("button", { name: "Imprimir", exact: true })).toBeEnabled();

      const texto = textoPDF(servidos[0].pdf);
      // Todo el servicio, ordenado por cama, con su cabecera y la paginación.
      const posiciones = nombres.map((n) => texto.indexOf(n));
      expect(posiciones.every((p) => p >= 0)).toBe(true);
      expect([...posiciones].sort((a, b) => a - b)).toEqual(posiciones);
      expect(texto).toContain(`Ortopedia E2E ${s.sufijo}`);
      expect(texto).toContain(`Hospital E2E ${s.sufijo}`);
      expect(texto).toContain("S52.5 - Fractura de radio distal izquierdo");
      expect(texto).toMatch(/Hoja 1 de 1/);
      expect(texto).toContain("Argus V1");
      expect(texto).not.toContain(vecino.nombres[0]);
      expect(texto).not.toContain(`Ortopedia E2E ${vecino.s.sufijo}`);
      // Cada PDF que sale (también la vista previa) queda en la bitácora.
      expect(impresionesDe(s.servicioId)).toBe(antes + 1);

      // Cambiar una opción pide otro PDF con esa opción; el anterior, si sigue en camino, se cancela.
      let soltar = () => {};
      const detenida = new Promise<void>((listo) => (soltar = listo));
      await page.route("**/api/censo/impreso", async (ruta) => {
        if (
          (ruta.request().postDataJSON() as { opciones?: { estilo?: string } }).opciones?.estilo ===
          "banda"
        ) {
          await detenida;
          await ruta.abort().catch(() => {});
          return;
        }
        await ruta.fallback();
      });
      const canceladas: string[] = [];
      page.on("requestfailed", (q) => {
        if (q.url().endsWith("/api/censo/impreso")) canceladas.push(q.failure()?.errorText ?? "");
      });
      await modal.getByRole("radio", { name: "Banda" }).check({ force: true });
      await expect(modal.locator("[data-vista-previa]")).toHaveAttribute("aria-busy", "true");
      await expect(modal.getByRole("status")).toContainText("Generando la vista previa");
      const ultima = page.waitForResponse((q) => q.url().endsWith("/api/censo/impreso"));
      await modal.getByRole("radio", { name: "Tinta" }).check({ force: true });
      await ultima;
      soltar();
      await expect.poll(() => canceladas.length).toBeGreaterThan(0);
      await page.unroute("**/api/censo/impreso");
      await modalListo(page);
      await modal.getByRole("radio", { name: "Escala de grises" }).check({ force: true });
      await modal.getByRole("radio", { name: "Grande" }).check({ force: true });
      await modalListo(page);
      // «Grises» y «Grande» seguidos: el navegador cancela la de «grises», pero `ruta.fetch()` ya la
      // llevó al servidor y puede terminar DESPUÉS de la de «grande» (con la máquina cargada). Por eso
      // no se mira la última que llegó, sino que esté la de las últimas opciones.
      await expect
        .poll(() =>
          servidos.some(({ cuerpo }) => {
            const o = (cuerpo as { opciones?: Record<string, unknown> }).opciones;
            return o?.estilo === "tinta" && o.color === "grises" && o.tamano === "grande";
          }),
        )
        .toBe(true);
      await expect(modal.locator("[data-pacientes-impreso]")).toHaveText("3 de 3");

      // Segundo toque: «Imprimir» abre el diálogo de impresión con ese mismo PDF (sin pedir otro);
      // el panel de entrega lo deja abrir o bajar.
      await expect.poll(() => enCamino).toBe(0);
      const pedidas = servidos.length;
      {
        await modal.locator("[data-imprimir-modal]").click();
        const descarga = page.waitForEvent("download");
        await modal.locator("[data-descargar-documento]").click();
        const d = await descarga;
        expect(d.suggestedFilename()).toMatch(/^censo-\d{4}-\d{2}-\d{2}\.pdf$/);
        const bajado = readFileSync(await d.path());
        // Es, byte por byte, el PDF que el servidor generó con las últimas opciones (con la
        // máquina cargada, una petición cancelada puede terminar en el servidor después).
        const ultimo = servidos.findLast(
          (x) =>
            JSON.stringify((x.cuerpo as { opciones?: unknown }).opciones) ===
            JSON.stringify({
              estilo: "tinta",
              color: "grises",
              tamano: "grande",
              papel: "carta",
              columnas: "pantalla",
              filtros: true,
              anexoRecomendaciones: true,
              filas: "grupos",
            }),
        );
        expect(ultimo).toBeTruthy();
        expect(bajado.equals(ultimo!.pdf)).toBe(true);
        // Letra grande: el nombre parte renglón; basta con la parte que no se separa.
        for (const n of nombres)
          expect(textoPDF(bajado)).toContain(n.replace(/^Paciente Prueba /, ""));
      }
      expect(servidos.length).toBe(pedidas);

      // Si el servidor falla, el error se ve en el modal con «Reintentar».
      await page.route("**/api/censo/impreso", (ruta) =>
        ruta.fulfill({
          status: 500,
          contentType: "text/plain; charset=utf-8",
          body: "No se pudo generar el censo. Vuelve a intentarlo.",
        }),
      );
      await modal.getByRole("radio", { name: "Normal" }).check({ force: true });
      await expect(
        modal.getByRole("alert").filter({ hasText: "No se pudo generar el censo" }),
      ).toBeVisible();
      await expect(modal.getByRole("button", { name: "Reintentar" })).toBeVisible();
    } finally {
      await navegador.close();
    }
  });

test("filtros y estilo: «8 de 30 · filtrado», quitar filtros, el de la jefatura y el propio recordado", async ({
  baseURL,
}) => {
  const { s, nombres } = await servicioConPacientes(3);
  // El jefe fijó Tinta, gris, normal para el servicio (0360).
  psql(`update public.configuracion_servicio
           set banderas = jsonb_set(banderas, '{censo,impreso}',
                                    '{"estilo": "tinta", "color": "grises", "tamano": "normal"}')
         where servicio_id = '${s.servicioId}'`);
  const navegador = await lanzar("chromium");
  try {
    const ctx = await navegador.newContext({
      baseURL,
      viewport: { width: 1280, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await entrar(ctx, s);
    // Un filtro en pantalla: buscar al primero.
    await page.getByRole("searchbox").first().fill(nombres[0]);
    const boton = page.getByRole("button", { name: "Imprimir censo" });
    await esperarHidratacion(boton);
    const primera = page.waitForRequest((q) => q.url().endsWith("/api/censo/impreso"));
    await boton.click();
    expect((await primera).postDataJSON()).toMatchObject({
      opciones: { estilo: "tinta", color: "grises", tamano: "normal", filtros: true },
    });
    const modal = await modalListo(page);
    await expect(modal.locator("[data-pacientes-impreso]")).toHaveText("1 de 3 · filtrado");
    await expect(modal.getByRole("radio", { name: "Tinta" })).toBeChecked();
    await expect(modal.locator("[data-como-jefatura]")).toHaveCount(0);
    // Sin los filtros de la pantalla: todos.
    await modal.getByText("Aplicar los filtros de la pantalla").click();
    await modalListo(page);
    await expect(modal.locator("[data-pacientes-impreso]")).toHaveText("3 de 3");

    // Cambia a Banda: se recuerda a su nombre (no toca el del servicio).
    await modal.getByRole("radio", { name: "Banda" }).check({ force: true });
    await modalListo(page);
    await expect
      .poll(() =>
        psql(`select impreso ->> 'estilo' from public.vistas_de_censo
               where servicio_id = '${s.servicioId}'`),
      )
      .toBe("banda");
    expect(
      psql(`select banderas #>> '{censo,impreso,estilo}' from public.configuracion_servicio
             where servicio_id = '${s.servicioId}'`),
    ).toBe("tinta");
    await page.keyboard.press("Escape");

    // Al volver, abre con su última elección; «Como la jefatura» la restablece y la olvida.
    await page.reload();
    await esperarHidratacion(page.getByRole("button", { name: "Imprimir censo" }));
    await page.getByRole("button", { name: "Imprimir censo" }).click();
    const otra = await modalListo(page);
    await expect(otra.getByRole("radio", { name: "Banda" })).toBeChecked();
    await otra.locator("[data-como-jefatura]").click();
    await modalListo(page);
    await expect(otra.getByRole("radio", { name: "Tinta" })).toBeChecked();
    await expect
      .poll(() =>
        psql(`select coalesce(impreso::text, 'nulo') from public.vistas_de_censo
               where servicio_id = '${s.servicioId}'`),
      )
      .toBe("nulo");
  } finally {
    await navegador.close();
  }
});

test("WebKit, iPhone 390 px: «Imprimir censo» desde el menú «···» abre la hoja y entrega el PDF", async ({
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
    await page.getByRole("menuitem", { name: "Imprimir censo" }).click();
    expect((await respuesta).status()).toBe(200);
    const modal = await modalListo(page);
    await expect(modal.locator("[data-pacientes-impreso]")).toHaveText("2 de 2");
    // Este WebKit no tiene hoja de compartir archivos: el PDF en otra pestaña (en el iPhone, la hoja
    // de compartir; ver impresion-fiable.spec.ts) y el panel para abrirlo o bajarlo.
    const [pestana] = await Promise.all([
      ctx.waitForEvent("page"),
      modal.locator("[data-imprimir-modal]").click(),
    ]);
    // (Sin visor de PDF, la pestaña nueva lo descarga: basta con que se abrió.)
    expect(pestana).toBeTruthy();
    await pestana.close();
    await expect(modal.locator("[data-panel-entrega]")).toContainText("se abrió en otra pestaña");
    const descarga = page.waitForEvent("download");
    await modal.locator("[data-descargar-documento]").click();
    const d = await descarga;
    expect(d.suggestedFilename()).toMatch(/^censo-\d{4}-\d{2}-\d{2}\.pdf$/);
    const texto = textoPDF(readFileSync(await d.path()));
    for (const n of nombres) expect(texto).toContain(n);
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
