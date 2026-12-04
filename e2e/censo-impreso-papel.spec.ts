import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { nssFicticio, sembrarCensoIngreso } from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";

// j1 · La hoja del censo salía corrida a la izquierda y cortada: el diálogo de impresión de
// Brave/Chrome estaba en A4 con carta en la bandeja (el navegador no toma el tamaño del PDF). Aquí,
// con el Chromium COMPLETO (con visor de PDF, el camino del botón «Imprimir»):
//  - lo que se manda a imprimir es el DOCUMENTO PDF del marco, no la página que lo contiene;
//  - el PDF sale en el papel elegido con su caja exacta (carta 792×612, A4 842×595), sin giro;
//  - antes de imprimir, el aviso «Papel: Carta» dice qué dejar en el diálogo; «Entendido» lo cierra
//    para siempre en ese navegador, y vuelve si se elige otro papel;
//  - el papel que fija la jefatura (0430) es con el que abre el modal; el propio se recuerda.
// Datos ficticios. Con CAPTURAS_J1=1 deja la captura del modal en docs/capturas/.
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 120_000 });

const CHROMIUM_LOCAL = "/opt/pw-browsers/chromium";

async function lanzarConVisor(): Promise<Browser> {
  const completo = !process.env.CI && existsSync(CHROMIUM_LOCAL) ? CHROMIUM_LOCAL : undefined;
  return chromium.launch(completo ? { executablePath: completo } : { channel: "chromium" });
}

async function servicioConUnPaciente(n = 1) {
  const s = await sembrarCensoIngreso();
  const cliente = await dispositivoDe(s.servicioId, s.residente);
  for (let i = 1; i <= n; i++) {
    const { error } = await cliente.schema("app").rpc("fn_ingresar_paciente", {
      p_clave_idempotencia: crypto.randomUUID(),
      p_nombre_completo: `Paciente Prueba Papel ${n > 1 ? `${i} ` : ""}${s.sufijo}`,
      p_via_ingreso: "urgencias",
      p_nss: nssFicticio(),
      p_agregado: "1M1980OR",
      p_diagnostico_cie10: "S52.5",
      p_diagnostico_texto: "Fractura de radio distal izquierdo",
      p_lado: "izquierdo",
      p_cama: String(i),
      p_comorbilidades: [],
      p_sin_alergias_conocidas: true,
      p_anticoagulante: false,
    } as never);
    if (error) throw new Error(`ingreso: ${error.message}`);
  }
  return s;
}

/** Caja de la primera hoja (pdfinfo): [ancho, alto] en puntos y el giro. */
function cajaPDF(pdf: Buffer): { ancho: number; alto: number; giro: number } {
  const dir = mkdtempSync(join(tmpdir(), "e2e-papel-"));
  try {
    const archivo = join(dir, "x.pdf");
    writeFileSync(archivo, pdf);
    const t = execFileSync("pdfinfo", ["-box", archivo], { encoding: "utf8" });
    const m = /MediaBox:\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(t)!;
    return {
      ancho: Number(m[3]) - Number(m[1]),
      alto: Number(m[4]) - Number(m[2]),
      giro: Number(/rot:\s+(\d+)/.exec(t)?.[1] ?? 0),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function modalListo(page: Page) {
  const modal = page.getByRole("dialog", { name: "Imprimir censo" });
  await expect(modal).toBeVisible();
  await expect(modal.locator("[data-vista-previa]")).not.toHaveAttribute("aria-busy", "true", {
    timeout: 30_000,
  });
  return modal;
}

test("con visor de PDF: imprime el PDF del marco en su papel y avisa qué dejar en el diálogo", async ({
  baseURL,
}) => {
  const s = await servicioConUnPaciente();
  const navegador = await lanzarConVisor();
  try {
    const ctx = await navegador.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const servidos: { opciones: Record<string, unknown>; pdf: Buffer }[] = [];
    await ctx.route("**/api/censo/impreso", async (ruta) => {
      const r = await ruta.fetch();
      servidos.push({
        opciones: (ruta.request().postDataJSON() as { opciones: Record<string, unknown> }).opciones,
        pdf: await r.body(),
      });
      await ruta.fulfill({ response: r });
    });
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
    await page.goto("/censo");
    const boton = page.getByRole("button", { name: "Imprimir censo" });
    await esperarHidratacion(boton);
    expect(await page.evaluate(() => navigator.pdfViewerEnabled)).toBe(true);
    await boton.click();
    const modal = await modalListo(page);

    // El papel de fábrica: carta, y el PDF es carta horizontal de verdad (sin giro).
    await expect(modal.getByRole("radio", { name: "Carta" })).toBeChecked();
    expect(servidos.at(-1)!.opciones).toMatchObject({ papel: "carta" });
    expect(cajaPDF(servidos.at(-1)!.pdf)).toEqual({ ancho: 792, alto: 612, giro: 0 });

    // El aviso: qué dejar en el diálogo del navegador.
    const aviso = modal.locator("[data-aviso-papel]");
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText("Papel: Carta horizontal");
    await expect(aviso).toContainText("Tamaño del papel: Carta");
    await expect(aviso).toContainText("Escala: Predeterminado");
    if (process.env.CAPTURAS_J1) {
      const dir = "docs/capturas/j1-censo-impreso-centrado";
      mkdirSync(dir, { recursive: true });
      await page.waitForTimeout(800);
      await modal.screenshot({ path: `${dir}/modal-aviso-papel-escritorio-1440.png` });
    }

    // «Imprimir» imprime la PÁGINA, pero con solo las hojas del PDF (dibujadas con pdf.js a 300 ppp)
    // en un contenedor propio y del tamaño de su papel; lo demás se oculta al imprimir (t2-impresion:
    // `print()` del visor incrustado no hacía nada en Chrome ni Edge).
    await page.evaluate(() => {
      const w = window as unknown as {
        __impreso?: { hojas: number; ancho: number; css: string }[];
      };
      w.__impreso = [];
      window.print = () => {
        const imgs = [
          ...document.querySelectorAll<HTMLImageElement>("div[data-impresion-argus] img"),
        ];
        const css = [...document.querySelectorAll("style[data-impresion-argus]")]
          .map((e) => e.textContent ?? "")
          .join("");
        w.__impreso!.push({ hojas: imgs.length, ancho: imgs[0]?.naturalWidth ?? 0, css });
        window.dispatchEvent(new Event("beforeprint"));
        window.dispatchEvent(new Event("afterprint"));
      };
    });
    await modal.locator("[data-imprimir-modal]").click();
    await expect
      .poll(
        () => page.evaluate(() => (window as unknown as { __impreso: unknown[] }).__impreso.length),
        { timeout: 45_000 },
      )
      .toBe(1);
    const [impreso] = await page.evaluate(
      () =>
        (window as unknown as { __impreso: { hojas: number; ancho: number; css: string }[] })
          .__impreso,
    );
    expect(impreso.hojas).toBe(1);
    // Carta horizontal (11") a 300 ppp.
    expect(impreso.ancho).toBeGreaterThanOrEqual(3300);
    expect(impreso.css).toContain("@page { size: 792pt 612pt; margin: 0; }");
    // Tras imprimir, el contenedor se queda oculto hasta que se vuelve a tocar la página (en iOS
    // `afterprint` llega con el diálogo aún abierto: u1-impresion-ipad); con el toque se quita.
    await expect(page.locator("div[data-impresion-argus]")).toBeHidden();

    // «Entendido»: no vuelve en este navegador…
    await aviso.locator("[data-aviso-papel-entendido]").click();
    await expect(aviso).toHaveCount(0);
    await expect(page.locator("[data-impresion-argus]")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.reload();
    await esperarHidratacion(page.getByRole("button", { name: "Imprimir censo" }));
    await page.getByRole("button", { name: "Imprimir censo" }).click();
    const otra = await modalListo(page);
    await expect(otra.locator("[data-aviso-papel]")).toHaveCount(0);

    // …hasta que se elige otro papel: el PDF sale en A4 exacto y el aviso dice A4.
    await otra.getByRole("radio", { name: "A4" }).check({ force: true });
    await modalListo(page);
    await expect.poll(() => servidos.at(-1)!.opciones.papel).toBe("a4");
    const a4 = cajaPDF(servidos.at(-1)!.pdf);
    expect(a4.ancho).toBeCloseTo(841.89, 0);
    expect(a4.alto).toBeCloseTo(595.28, 0);
    expect(a4.giro).toBe(0);
    await expect(otra.locator("[data-aviso-papel]")).toContainText("Tamaño del papel: A4");
    // La elección se recuerda a su nombre (sin tocar la de la jefatura).
    await expect
      .poll(() =>
        psql(`select impreso ->> 'papel' from public.vistas_de_censo
               where servicio_id = '${s.servicioId}'`),
      )
      .toBe("a4");
    // Oficio: la hoja larga.
    await otra.getByRole("radio", { name: "Oficio" }).check({ force: true });
    await modalListo(page);
    await expect.poll(() => servidos.at(-1)!.opciones.papel).toBe("oficio");
    expect(cajaPDF(servidos.at(-1)!.pdf)).toEqual({ ancho: 1008, alto: 612, giro: 0 });
  } finally {
    await navegador.close();
  }
});

test("el papel de la jefatura (0430) es con el que abre el modal", async ({ baseURL }) => {
  const s = await servicioConUnPaciente();
  psql(`update public.configuracion_servicio
           set banderas = jsonb_set(banderas, '{censo,impreso}',
             '{"estilo": "barra", "color": "color", "tamano": "compacto", "papel": "a4"}')
         where servicio_id = '${s.servicioId}'`);
  const navegador = await chromium.launch({
    executablePath:
      !process.env.CI && existsSync("/opt/pw-browsers/chromium_headless_shell")
        ? "/opt/pw-browsers/chromium_headless_shell"
        : undefined,
  });
  try {
    const ctx = await navegador.newContext({
      baseURL,
      viewport: { width: 1280, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
    await page.goto("/censo");
    const boton = page.getByRole("button", { name: "Imprimir censo" });
    await esperarHidratacion(boton);
    const primera = page.waitForRequest((q) => q.url().endsWith("/api/censo/impreso"));
    await boton.click();
    expect((await primera).postDataJSON()).toMatchObject({ opciones: { papel: "a4" } });
    const modal = await modalListo(page);
    await expect(modal.getByRole("radio", { name: "A4" })).toBeChecked();
    // En escritorio siempre hay diálogo de impresión (también sin visor de PDF; t2-impresion): el
    // aviso dice qué papel elegir en él, el de la jefatura.
    await expect(modal.locator("[data-aviso-papel]")).toContainText("A4");
    // Y el GET (sin opciones) también sale en el papel de la jefatura.
    const r = await ctx.request.get("/api/censo/impreso");
    const c = cajaPDF(await r.body());
    expect(c.ancho).toBeCloseTo(841.89, 0);
    expect(c.alto).toBeCloseTo(595.28, 0);
  } finally {
    await navegador.close();
  }
});

// Capturas del modal con «Filas» y de un PDF «como en pantalla» (solo con CAPTURAS_J1=1).
test("capturas: «Mi vista» por cama, el modal con «Filas» y el PDF como en pantalla", async ({
  baseURL,
}) => {
  test.skip(!process.env.CAPTURAS_J1, "solo con CAPTURAS_J1=1");
  const s = await servicioConUnPaciente(4);
  const navegador = await lanzarConVisor();
  try {
    const ctx = await navegador.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const pdfs: Buffer[] = [];
    await ctx.route("**/api/censo/impreso", async (ruta) => {
      const r = await ruta.fetch();
      pdfs.push(await r.body());
      await ruta.fulfill({ response: r });
    });
    const page = await ctx.newPage();
    await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.residente)}`);
    await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 20_000 });
    await page.goto("/censo");
    await esperarHidratacion(page.getByRole("button", { name: "Imprimir censo" }));
    await page
      .locator("label:visible")
      .filter({ hasText: /^Mi vista$/ })
      .click();
    await page.getByRole("button", { name: /^Filtrar y ordenar Cama/ }).click();
    await page.getByRole("button", { name: "Z → A" }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Imprimir censo" }).click();
    const modal = await modalListo(page);
    await expect(
      modal
        .getByRole("radiogroup", { name: "Filas" })
        .getByRole("radio", { name: "Como en pantalla" }),
    ).toBeChecked();
    const dir = "docs/capturas/j1-censo-impreso-centrado";
    mkdirSync(dir, { recursive: true });
    await page.waitForTimeout(1200);
    await modal.screenshot({ path: `${dir}/modal-filas-como-en-pantalla-1440.png` });
    const carpeta = mkdtempSync(join(tmpdir(), "e2e-filas-"));
    try {
      writeFileSync(join(carpeta, "x.pdf"), pdfs.at(-1)!);
      execFileSync("pdftoppm", [
        "-r",
        "110",
        "-f",
        "1",
        "-l",
        "1",
        "-png",
        "-singlefile",
        join(carpeta, "x.pdf"),
        `${dir}/pdf-como-en-pantalla-mi-vista-por-cama`,
      ]);
    } finally {
      rmSync(carpeta, { recursive: true, force: true });
    }
  } finally {
    await navegador.close();
  }
});
