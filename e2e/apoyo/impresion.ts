import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, type Route } from "@playwright/test";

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

/** Un PDF que respondió el servidor y la petición que lo pidió (su cuerpo JSON, en texto). */
export interface PdfServido {
  pedido: string;
  pdf: Buffer;
}

/**
 * Captura los PDF que responde el servidor en `patron` AL PASAR POR LA RED (`route.fetch()`), no
 * con `response.body()`: en las compilaciones de Chromium de `playwright install` (las del CI),
 * `response.body()` llega VACÍO cuando la página leyó el cuerpo con `Response.blob()`, como hacen el
 * censo y los formatos (ver «Nota: el impreso en el CI (2)» en
 * docs/estado/reportes/f1-censo-impreso.md). La ruta reenvía la petición tal cual. Solo se guardan
 * las respuestas 200 que de verdad son un PDF (`%PDF-`). `filtro` elige por el cuerpo de la petición.
 */
export async function capturarPdfs(
  page: Page,
  patron: string,
  filtro: (pedido: string) => boolean = () => true,
): Promise<{ servidos: PdfServido[]; soltar: () => Promise<void> }> {
  const servidos: PdfServido[] = [];
  const manejador = async (ruta: Route) => {
    const pedido = ruta.request().postData() ?? "";
    if (!filtro(pedido)) {
      await ruta.fallback();
      return;
    }
    try {
      const delServidor = await ruta.fetch();
      const pdf = await delServidor.body();
      if (delServidor.ok() && esPdf(pdf)) servidos.push({ pedido, pdf });
      await ruta.fulfill({ response: delServidor, body: pdf });
    } catch {
      // La página canceló la petición (otra opción de la vista previa) o cerró: nada que entregar.
      await ruta.abort().catch(() => {});
    }
  };
  await page.route(patron, manejador);
  return { servidos, soltar: () => page.unroute(patron, manejador) };
}

export function esPdf(b: Buffer | undefined): boolean {
  return Boolean(b && b.length > 5 && b.subarray(0, 5).toString("latin1") === "%PDF-");
}

/**
 * Formato (HojaSolicitud) en escritorio: espera la vista previa, toca «Imprimir» y devuelve el PDF
 * registrado (la respuesta de «emitir»/«reimprimir», tomada al pasar por la red). Con el diálogo
 * abierto, la hoja marca (si es de un pendiente) y se cierra sola.
 */
export async function imprimirFormato(page: Page, hoja: Locator): Promise<Buffer> {
  // Un cambio en la captura pide otra vista previa 450 ms después (y mientras llega, «Imprimir» se
  // desactiva): si la prueba acaba de tocar una opción, el clic podía caer en ese instante y
  // perderse (visto en modo CI, u1-impresion-ipad). Se deja pasar ese plazo antes de mirar.
  await page.waitForTimeout(600);
  await expect(hoja.locator("[data-vista-previa-formato]")).not.toHaveAttribute(
    "aria-busy",
    "true",
    { timeout: 45_000 },
  );
  const boton = hoja.locator("[data-imprimir-formato]");
  await expect(boton).toBeEnabled({ timeout: 20_000 });
  // La impresora simulada (`window.print` contado y con `beforeprint`/`afterprint`), si la prueba
  // no la puso ya: el `print()` nativo del Chromium «headless shell» del CI, con la máquina cargada,
  // puede tardar más que la espera y dejar la hoja abierta. Lo que se prueba es la app.
  if (!(await page.evaluate(() => "__impresion" in window))) await page.evaluate(simularImpresora);
  const { servidos, soltar } = await capturarPdfs(page, "**/api/formatos", (pedido) =>
    /"modo":"(emitir|reimprimir)"/.test(pedido),
  );
  try {
    await boton.click();
    await expect.poll(() => servidos.length, { timeout: 45_000 }).toBeGreaterThan(0);
  } finally {
    await soltar();
  }
  // Con el diálogo abierto, la hoja marca (si es de un pendiente) y después se cierra.
  await expect(hoja).toBeHidden({ timeout: 45_000 });
  return servidos[0].pdf;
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

/** El texto de cada hoja de un PDF (con pdf.js, que ya es dependencia de la app), espacios normalizados. */
export async function textoPorHoja(pdf: Buffer): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const tarea = pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: true });
  const doc = await tarea.promise;
  const hojas: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const c = await (await doc.getPage(n)).getTextContent();
    const partes = c.items.flatMap((i) => ("str" in i ? [i.str] : []));
    hojas.push(partes.join(" ").replace(/\s+/g, " "));
  }
  await tarea.destroy();
  return hojas;
}

/** El texto completo de un PDF, espacios normalizados. */
export async function textoDePdf(pdf: Buffer): Promise<string> {
  return (await textoPorHoja(pdf)).join(" ").replace(/\s+/g, " ");
}

/** Cómo se presenta un aparato a la página (lo que lee src/componentes/impresion/camino.ts). */
export interface Aparato {
  /** `navigator.platform` (Safari y Firefox no tienen `userAgentData`; se quita). */
  plataforma: string;
  /** `navigator.maxTouchPoints`. */
  puntos: number;
  /** Abierta desde la pantalla de inicio (`navigator.standalone`, `display-mode: standalone`). */
  standalone: boolean;
}

/** Un iPad: desde iPadOS 13 Safari dice ser un Mac («MacIntel»); lo delata la pantalla táctil. */
export const IPAD: Aparato = { plataforma: "MacIntel", puntos: 5, standalone: false };
export const IPAD_INSTALADA: Aparato = { ...IPAD, standalone: true };
/** Un Mac con Safari (también comparte archivos, pero imprime con el diálogo). */
export const MAC: Aparato = { plataforma: "MacIntel", puntos: 0, standalone: false };
/** Una PC con pantalla táctil (Edge también comparte archivos en Windows). */
export const PC_TACTIL: Aparato = { plataforma: "Win32", puntos: 10, standalone: false };

/** Agente de usuario de Safari en iPadOS (idéntico al de un Mac). */
export const UA_IPAD =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15";

/** Script de inicio (u1-impresion-ipad): el aparato como lo ve la página. */
export function simularAparato({ plataforma, puntos, standalone }: Aparato) {
  const nav = Navigator.prototype as unknown as Record<string, unknown>;
  Object.defineProperty(nav, "platform", { configurable: true, get: () => plataforma });
  Object.defineProperty(nav, "maxTouchPoints", { configurable: true, get: () => puntos });
  Object.defineProperty(nav, "userAgentData", { configurable: true, get: () => undefined });
  Object.defineProperty(nav, "standalone", { configurable: true, get: () => standalone });
  const original = window.matchMedia.bind(window);
  window.matchMedia = (q: string) => {
    if (/display-mode:\s*standalone/.test(q)) {
      const m = original("(min-width: 0px)");
      return Object.defineProperty(Object.create(m), "matches", { value: standalone });
    }
    return original(q);
  };
  (window as unknown as { __ipad: { standalone: boolean } }).__ipad = { standalone };
}

/**
 * Script de inicio (después de `simularImpresora` y `simularIPad`): `window.print()` como en iOS.
 * En la app instalada no hace nada (iOS lo ignora). En Safari avisa `beforeprint` y `afterprint`
 * un momento después, con el diálogo todavía abierto (WebKit, error 245171); después la prueba
 * puede volver a maquetar para imprimir, como hace iOS al elegir impresora, con
 * `page.emulateMedia({ media: "print" })`.
 */
export function impresoraDeIOS() {
  const w = window as unknown as {
    __impresion: { llamadas: number; hojas: number[]; anchos: number[]; sinDialogo: boolean };
    __ipad?: { standalone: boolean };
  };
  window.print = () => {
    w.__impresion.llamadas++;
    const imgs = [...document.querySelectorAll<HTMLImageElement>("div[data-impresion-argus] img")];
    w.__impresion.hojas.push(imgs.length);
    w.__impresion.anchos.push(...imgs.map((i) => i.naturalWidth));
    if (w.__ipad?.standalone || w.__impresion.sinDialogo) return;
    setTimeout(() => {
      window.dispatchEvent(new Event("beforeprint"));
      window.dispatchEvent(new Event("afterprint"));
    }, 50);
  };
}

/**
 * Lo que saldría al papel si el navegador volviera a maquetar la página para imprimir AHORA (como
 * iOS al elegir impresora): ¿se ven las hojas de Argus? ¿se ve algo de la pantalla?
 */
export async function loQueSaleAlPapel(page: Page): Promise<{ hojas: number; pantalla: boolean }> {
  await page.emulateMedia({ media: "print" });
  try {
    return await page.evaluate(() => {
      const visible = (el: Element) => el.getClientRects().length > 0;
      const hojas = [...document.querySelectorAll("div[data-impresion-argus] img")].filter(
        visible,
      ).length;
      const pantalla = [...document.body.children].some(
        (el) => !el.hasAttribute("data-impresion-argus") && el.tagName !== "SCRIPT" && visible(el),
      );
      return { hojas, pantalla };
    });
  } finally {
    await page.emulateMedia({ media: null });
  }
}
