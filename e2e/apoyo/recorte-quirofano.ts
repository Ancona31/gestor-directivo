import { expect, type Locator, type Page } from "@playwright/test";
import { colisiones } from "./colisiones";
import { pasoRecorte, revisarDocumento } from "./recorte";
import { esperarHidratacion } from "./reposo";
import { clienteDePruebas, psql } from "./supabase";

/**
 * Apoyo del recorte en Quirófano (el mismo paso de Piso: src/componentes/fotos/RecorteDocumento).
 * Fotos SINTÉTICAS (fotoDeHoja de ./recorte), nunca reales. Lo subido se descarga de Storage (con
 * la clave de las pruebas) y se revisa.
 */

/** Lado de la foto sintética (fotoDeHoja, por omisión). */
export const ORIGINAL = { ancho: 1500, alto: 2000 } as const;

/** Bytes de un archivo subido (public.archivos), descargados del Storage local. */
export async function descargarArchivo(
  archivoId: string,
): Promise<{ bytes: Buffer; mime: string }> {
  if (!/^[0-9a-f-]{36}$/.test(archivoId)) throw new Error(`id: ${archivoId}`);
  const [bucket, ruta, mime] = psql(
    `select bucket || '|' || ruta || '|' || mime from public.archivos
      where id = '${archivoId}' and subido_en is not null`,
  ).split("|");
  const { data, error } = await clienteDePruebas().storage.from(bucket).download(ruta);
  if (error || !data) throw new Error(`descarga: ${error?.message}`);
  return { bytes: Buffer.from(await data.arrayBuffer()), mime };
}

/**
 * Lo subido es la hoja recortada y enderezada, no la foto original: otras medidas, sin la mesa en
 * el contorno y la cuadrícula en su lugar.
 */
export async function esLaHojaRecortada(page: Page, jpeg: Buffer) {
  const r = await revisarDocumento(page, jpeg);
  const texto = JSON.stringify(r);
  expect(`${r.ancho}×${r.alto}`, texto).not.toBe(`${ORIGINAL.ancho}×${ORIGINAL.alto}`);
  expect(Math.abs(r.ancho / r.alto - ORIGINAL.ancho / ORIGINAL.alto), texto).toBeGreaterThan(0.01);
  expect(r.bordeOscuro / r.contorno, texto).toBeLessThan(0.05);
  expect(r.celdasEnSuLugar, texto).toBeGreaterThanOrEqual(r.celdas - 1);
  return r;
}

/**
 * El recorte abre en el modo esperado y se cambia de modo como en Piso: cuatro puntos ↔ marco
 * recto, y «Cuadrado» lo pasa al marco 1:1. Termina en el modo con que abrió.
 */
export async function cambiarDeModo(page: Page, modoEsperado: "hoja" | "marco") {
  const paso = pasoRecorte(page);
  await expect(paso).toBeVisible({ timeout: 20_000 });
  await expect(paso).toHaveAttribute("data-modo-recorte", modoEsperado);
  await expect(paso.getByRole("button", { name: "Usar así" })).toBeEnabled({ timeout: 20_000 });
  const alternar = paso.locator("[data-alternar-modo]");
  if (modoEsperado === "hoja") {
    await expect(paso.locator("[data-esquina]")).toHaveCount(4);
    await expect(paso.getByText("Se encontró la hoja.")).toBeVisible();
    await expect(alternar).toHaveText("Volver al marco");
    await alternar.click();
    await expect(paso).toHaveAttribute("data-modo-recorte", "marco");
    await expect(paso.locator("[data-esquina]")).toHaveCount(0);
    await paso.getByRole("button", { name: "Cuadrado" }).click();
    await expect(paso.getByRole("button", { name: "Cuadrado" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await paso.getByRole("button", { name: "Libre" }).click();
    await expect(alternar).toHaveText("Enderezar hoja");
    await alternar.click();
    await expect(paso).toHaveAttribute("data-modo-recorte", "hoja");
    await expect(paso.locator("[data-esquina]")).toHaveCount(4);
  } else {
    await alternar.click();
    await expect(paso).toHaveAttribute("data-modo-recorte", "hoja");
    await alternar.click();
    await expect(paso).toHaveAttribute("data-modo-recorte", "marco");
  }
}

/** Cancelar el recorte: se cierra y no queda nada elegido. */
export async function cancelarRecorte(page: Page) {
  const paso = pasoRecorte(page);
  await paso.getByRole("button", { name: "Cancelar" }).click();
  await expect(paso).toHaveCount(0);
}

/**
 * Con el recorte abierto: sin encimados ni texto recortado, sin desplazamiento de lado, y el paso
 * a pantalla completa (el escenario de la foto cabe y deja ver «Usar así» y «Tomar otra»).
 */
export async function recorteSinColisiones(page: Page, marca: string): Promise<string[]> {
  const paso = pasoRecorte(page);
  await expect(paso.getByRole("button", { name: "Usar así" })).toBeEnabled({ timeout: 20_000 });
  await page.waitForTimeout(300);
  const fallas = (await colisiones(page)).map((f) => `${marca} recorte: ${f}`);
  const medidas = await page.evaluate(() => {
    const d = document.querySelector<HTMLElement>("dialog[data-recorte][open]")!;
    const r = d.getBoundingClientRect();
    const dentro = [...d.querySelectorAll<HTMLElement>("button, h2, [data-escenario-recorte]")]
      .filter((e) => !e.closest(".sr-only") && e.getBoundingClientRect().width > 0)
      .filter((e) => {
        const b = e.getBoundingClientRect();
        return b.left < -0.5 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5;
      })
      .map((e) => e.textContent?.trim() || e.getAttribute("aria-label") || e.tagName);
    return {
      ancho: r.width,
      alto: r.height,
      vw: innerWidth,
      vh: innerHeight,
      lado: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      fuera: dentro,
    };
  });
  if (Math.abs(medidas.ancho - medidas.vw) > 1 || Math.abs(medidas.alto - medidas.vh) > 1)
    fallas.push(`${marca}: el recorte no ocupa la pantalla (${JSON.stringify(medidas)})`);
  if (medidas.lado > 1) fallas.push(`${marca}: la página se sale ${medidas.lado} px a lo ancho`);
  for (const f of medidas.fuera) fallas.push(`${marca}: «${f}» queda fuera de la pantalla`);
  return fallas;
}

export type OrigenArchivo = "camara" | "galeria" | "pdf";
const TEXTO_BOTON: Record<OrigenArchivo, string> = {
  camara: "Tomar foto",
  galeria: "Galería",
  pdf: "PDF",
};

/**
 * Elige un archivo con «Tomar foto», «Galería» o «PDF» como la persona: el toque abre el selector
 * del sistema y se le da el archivo. Comprueba que cada botón abre lo suyo, como en Piso: la
 * cámara trasera directo (`capture`), la galería de imágenes sin cámara, y solo PDF.
 */
export async function elegirCon(
  grupo: Locator,
  origen: OrigenArchivo,
  archivo: { name: string; mimeType: string; buffer: Buffer },
) {
  const page = grupo.page();
  const boton = grupo.locator(`[data-elegir="${origen}"]`);
  await expect(boton).toHaveText(TEXTO_BOTON[origen]);
  await esperarHidratacion(boton);
  const [selector] = await Promise.all([page.waitForEvent("filechooser"), boton.click()]);
  const entrada = selector.element();
  expect(await entrada.getAttribute("data-entrada")).toBe(origen);
  expect(await entrada.getAttribute("capture")).toBe(origen === "camara" ? "environment" : null);
  expect(await entrada.getAttribute("accept")).toBe(
    origen === "pdf" ? "application/pdf" : "image/*",
  );
  expect(selector.isMultiple()).toBe(false);
  await selector.setFiles(archivo);
}

/**
 * Los tres botones de un grupo se ven completos, en orden («Tomar foto», «Galería», «PDF»), dentro
 * de la pantalla y sin encimarse entre sí (si no caben en una fila, bajan al siguiente renglón).
 */
export async function tresBotonesEnOrden(grupo: Locator, marca: string): Promise<string[]> {
  return grupo.first().evaluate((g, marca) => {
    const fallas: string[] = [];
    const botones = [...g.querySelectorAll<HTMLElement>("[data-elegir]")];
    const textos = botones.map((b) => b.textContent?.trim());
    if (textos.join("|") !== "Tomar foto|Galería|PDF")
      fallas.push(`${marca}: botones ${JSON.stringify(textos)}`);
    const cajas = botones.map((b) => b.getBoundingClientRect());
    cajas.forEach((r, i) => {
      if (r.left < -0.5 || r.right > innerWidth + 0.5)
        fallas.push(`${marca}: «${textos[i]}» se sale de la pantalla`);
      if (botones[i].scrollWidth > botones[i].clientWidth + 1)
        fallas.push(`${marca}: «${textos[i]}» recortado`);
      for (let j = 0; j < i; j++) {
        const o = cajas[j];
        if (
          r.left < o.right - 0.5 &&
          o.left < r.right - 0.5 &&
          r.top < o.bottom - 0.5 &&
          o.top < r.bottom - 0.5
        )
          fallas.push(`${marca}: «${textos[i]}» se encima con «${textos[j]}»`);
      }
    });
    return fallas;
  }, marca);
}
