import { readFileSync } from "node:fs";
import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Cómo sale un PDF en las pruebas (t2-impresion). La app ya no confía en el visor de PDF del
 * navegador: en escritorio llama a `window.print()` de la página con las hojas dibujadas y da la
 * hoja por impresa cuando el navegador avisa que abrió el diálogo (`beforeprint`/`afterprint`; el
 * Chromium «headless shell» los dispara solo, sin diálogo); en el teléfono abre la hoja de
 * compartir. Sin preguntas. El PDF se toma de la respuesta del servidor o de «Descargar».
 */

/** Toca «Descargar» del panel de entrega y devuelve el PDF. */
export async function bajarDelPanel(page: Page, donde: Locator): Promise<Buffer> {
  const boton = donde.locator("[data-descargar-documento]");
  await expect(boton).toBeVisible({ timeout: 30_000 });
  const [descarga] = await Promise.all([page.waitForEvent("download"), boton.click()]);
  return readFileSync((await descarga.path())!);
}

/**
 * Formato (HojaSolicitud) en escritorio: espera la vista previa, toca «Imprimir» y devuelve el PDF
 * registrado (la respuesta de «emitir»/«reimprimir»). Con el diálogo abierto, la hoja se cierra sola.
 */
export async function imprimirFormato(page: Page, hoja: Locator): Promise<Buffer> {
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    { timeout: 45_000 },
  );
  const boton = hoja.locator("[data-imprimir-formato]");
  await expect(boton).toBeEnabled({ timeout: 20_000 });
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/formatos") &&
        /"modo":"(emitir|reimprimir)"/.test(r.request().postData() ?? ""),
      { timeout: 45_000 },
    ),
    boton.click(),
  ]);
  expect(respuesta.ok()).toBe(true);
  const pdf = await respuesta.body();
  // Con el diálogo abierto, la hoja marca (si es de un pendiente) y después se cierra.
  await expect(hoja).toBeHidden({ timeout: 45_000 });
  return pdf;
}

/**
 * Censo (modal «Imprimir censo») en escritorio: espera la vista previa, toca «Imprimir» (abre el
 * diálogo de impresión) y baja el PDF del panel de entrega.
 */
export async function imprimirCenso(page: Page, modal: Locator): Promise<Buffer> {
  await expect(modal.locator("[data-vista-previa]")).not.toHaveAttribute("aria-busy", "true", {
    timeout: 45_000,
  });
  const boton = modal.locator("[data-imprimir-modal]");
  await expect(boton).toBeEnabled({ timeout: 20_000 });
  await boton.click();
  return bajarDelPanel(page, modal);
}

/**
 * Script de inicio: `window.print()` contado (cuántas veces, cuántas hojas había para el papel y
 * de qué tamaño en píxeles). Como un navegador de verdad, avisa `beforeprint`/`afterprint`; con
 * `window.__impresion.sinDialogo = true` no avisa nada (el navegador no abrió el diálogo).
 */
export function simularImpresora() {
  const w = window as unknown as {
    __impresion: { llamadas: number; hojas: number[]; anchos: number[]; sinDialogo: boolean };
  };
  w.__impresion = { llamadas: 0, hojas: [], anchos: [], sinDialogo: false };
  window.print = () => {
    w.__impresion.llamadas++;
    const imgs = [...document.querySelectorAll<HTMLImageElement>("div[data-impresion-argus] img")];
    w.__impresion.hojas.push(imgs.length);
    w.__impresion.anchos.push(...imgs.map((i) => i.naturalWidth));
    if (w.__impresion.sinDialogo) return;
    window.dispatchEvent(new Event("beforeprint"));
    window.dispatchEvent(new Event("afterprint"));
  };
}

export interface Impresiones {
  llamadas: number;
  hojas: number[];
  anchos: number[];
  sinDialogo: boolean;
}

export async function impresiones(page: Page): Promise<Impresiones> {
  return page.evaluate(() => (window as unknown as { __impresion: Impresiones }).__impresion);
}

export async function sinDialogo(page: Page, valor: boolean) {
  await page.evaluate((v) => {
    (window as unknown as { __impresion: Impresiones }).__impresion.sinDialogo = v;
  }, valor);
}

export type ModoCompartir = "resolver" | "AbortError" | "NotAllowedError" | "sin_compartir";

/**
 * Script de inicio: una hoja de compartir simulada. Como la de verdad, exige el toque vigente
 * (sin él, NotAllowedError). `window.__compartir.modo` decide qué pasa: «resolver» (se compartió),
 * «AbortError» (la persona la cerró), «NotAllowedError» (el navegador no la abrió) o
 * «sin_compartir» (`canShare` dice que no).
 */
export function simularCompartir() {
  const estado = {
    modo: "resolver" as string,
    llamadas: 0,
    tipos: [] as string[],
    conToque: [] as boolean[],
  };
  (window as unknown as { __compartir: typeof estado }).__compartir = estado;
  const nav = Navigator.prototype as unknown as Record<string, unknown>;
  Object.defineProperty(nav, "canShare", {
    configurable: true,
    value: (d?: { files?: File[] }) => estado.modo !== "sin_compartir" && Boolean(d?.files?.length),
  });
  Object.defineProperty(nav, "share", {
    configurable: true,
    value: (d: { files?: File[] }) => {
      estado.llamadas++;
      const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } })
        .userActivation;
      const activo = ua ? ua.isActive : true;
      estado.conToque.push(activo);
      for (const f of d.files ?? []) estado.tipos.push(f.type);
      if (!activo) return Promise.reject(new DOMException("Sin toque", "NotAllowedError"));
      if (estado.modo === "resolver") return Promise.resolve();
      return Promise.reject(new DOMException("Simulado", estado.modo));
    },
  });
}

export async function modoCompartir(page: Page, modo: ModoCompartir) {
  await page.evaluate((m) => {
    (window as unknown as { __compartir: { modo: string } }).__compartir.modo = m;
  }, modo);
}

export async function comparticiones(
  page: Page,
): Promise<{ llamadas: number; tipos: string[]; conToque: boolean[] }> {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __compartir: { llamadas: number; tipos: string[]; conToque: boolean[] };
        }
      ).__compartir,
  );
}

/** El texto de un PDF (con pdf.js, que ya es dependencia de la app), espacios normalizados. */
export async function textoDePdf(pdf: Buffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const tarea = pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: true });
  const doc = await tarea.promise;
  const partes: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const c = await (await doc.getPage(n)).getTextContent();
    for (const i of c.items) if ("str" in i) partes.push(i.str);
  }
  await tarea.destroy();
  return partes.join(" ").replace(/\s+/g, " ");
}
