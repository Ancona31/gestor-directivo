import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import { esperarHidratacion } from "./reposo";

/**
 * Apoyo del paso de recorte (src/componentes/fotos/RecorteDocumento.tsx): imágenes SINTÉTICAS
 * (una hoja clara en perspectiva sobre un fondo oscuro, con una cuadrícula de colores y
 * renglones), aceptar el recorte y revisar que lo guardado sea solo el documento, enderezado.
 * Nunca fotos reales.
 */

/** Esquinas de la hoja en la foto (fracción del ancho y alto): perspectiva marcada. */
export const HOJA_EN_PERSPECTIVA = [
  { x: 0.2, y: 0.12 },
  { x: 0.84, y: 0.18 },
  { x: 0.9, y: 0.86 },
  { x: 0.12, y: 0.8 },
] as const;

/** Color del papel de la hoja sintética (gris cálido, ≈ 200 de luminancia). */
export const PAPEL = "#cfc8b6";
export const COLUMNAS = 3;
export const FILAS = 4;
/** Color de la celda (i, j) de la cuadrícula; debe caer en su lugar tras enderezar. */
export const colorCelda = (i: number, j: number) =>
  [60 + 70 * i, 50 + 45 * j, 190 - 50 * i] as const;

/**
 * Foto sintética en JPEG (bytes), dibujada en el navegador: fondo oscuro con grano y la hoja en
 * perspectiva (la cuadrícula se proyecta con la homografía exacta). Margen de papel blanco
 * alrededor de la cuadrícula, como una hoja impresa.
 */
export async function fotoDeHoja(
  page: Page,
  { ancho = 1500, alto = 2000, hoja = HOJA_EN_PERSPECTIVA } = {},
): Promise<Buffer> {
  const b64 = await page.evaluate(
    ({ ancho, alto, hoja, COLUMNAS, FILAS, PAPEL }) => {
      const H = (() => {
        // De la hoja (0–1) a la foto (px): homografía de 4 puntos.
        const d = [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ];
        const h = hoja.map((p) => [p.x * ancho, p.y * alto]);
        const A: number[][] = [];
        for (let i = 0; i < 4; i++) {
          const [x, y] = d[i];
          const [u, v] = h[i];
          A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
          A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
        }
        for (let c = 0; c < 8; c++) {
          let p = c;
          for (let f = c + 1; f < 8; f++) if (Math.abs(A[f][c]) > Math.abs(A[p][c])) p = f;
          [A[c], A[p]] = [A[p], A[c]];
          for (let f = 0; f < 8; f++) {
            if (f === c) continue;
            const k = A[f][c] / A[c][c];
            for (let j = c; j < 9; j++) A[f][j] -= k * A[c][j];
          }
        }
        const m = A.map((f, i) => f[8] / f[i]);
        return (u: number, v: number) => {
          const w = m[6] * u + m[7] * v + 1;
          return [(m[0] * u + m[1] * v + m[2]) / w, (m[3] * u + m[4] * v + m[5]) / w] as const;
        };
      })();
      const c = document.createElement("canvas");
      c.width = ancho;
      c.height = alto;
      const x = c.getContext("2d")!;
      x.fillStyle = "#26262c";
      x.fillRect(0, 0, ancho, alto);
      // Grano del fondo (mesa).
      let s = 7;
      for (let k = 0; k < 6000; k++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        const px = s % ancho;
        s = (s * 1664525 + 1013904223) >>> 0;
        const py = s % alto;
        x.fillStyle = k % 2 ? "#33333a" : "#1d1d22";
        x.fillRect(px, py, 3, 3);
      }
      const poligono = (pts: (readonly [number, number])[], color: string) => {
        x.beginPath();
        pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
        x.closePath();
        x.fillStyle = color;
        x.fill();
      };
      // Papel gris cálido, NO blanco: así un relleno blanco del PDF se distingue del documento.
      poligono([H(0, 0), H(1, 0), H(1, 1), H(0, 1)], PAPEL);
      // Cuadrícula de colores en u, v ∈ [0.1, 0.9] × [0.1, 0.7]; renglones debajo.
      for (let i = 0; i < COLUMNAS; i++) {
        for (let j = 0; j < FILAS; j++) {
          const u0 = 0.1 + (0.8 * i) / COLUMNAS;
          const u1 = 0.1 + (0.8 * (i + 1)) / COLUMNAS;
          const v0 = 0.1 + (0.6 * j) / FILAS;
          const v1 = 0.1 + (0.6 * (j + 1)) / FILAS;
          const [r, g, b] = [60 + 70 * i, 50 + 45 * j, 190 - 50 * i];
          poligono([H(u0, v0), H(u1, v0), H(u1, v1), H(u0, v1)], `rgb(${r} ${g} ${b})`);
        }
      }
      for (let k = 0; k < 6; k++) {
        const v0 = 0.75 + k * 0.03;
        poligono([H(0.1, v0), H(0.8, v0), H(0.8, v0 + 0.012), H(0.1, v0 + 0.012)], "#55555c");
      }
      return c.toDataURL("image/jpeg", 0.9).split(",")[1];
    },
    { ancho, alto, hoja: hoja.map((p) => ({ ...p })), COLUMNAS, FILAS, PAPEL },
  );
  return Buffer.from(b64, "base64");
}

/** El paso de recorte abierto. */
export const pasoRecorte = (page: Page) => page.locator("dialog[data-recorte][open]");

/**
 * Estudio de imagen: el recorte abre en el marco recto (Ángel, 18 dic). Toca «Enderezar hoja» y
 * espera los cuatro puntos (la hoja se busca en ese toque).
 */
export async function enderezarHoja(page: Page) {
  const paso = pasoRecorte(page);
  await expect(paso).toHaveAttribute("data-modo-recorte", "marco", { timeout: 20_000 });
  const boton = paso.getByRole("button", { name: "Enderezar hoja" });
  await expect(boton).toBeEnabled({ timeout: 20_000 });
  await esperarHidratacion(boton);
  await boton.click();
  await expect(paso).toHaveAttribute("data-modo-recorte", "hoja");
  await expect(paso.locator("[data-esquina]")).toHaveCount(4);
}

/** Espera el recorte con la hoja detectada (o no) y toca "Usar así". */
export async function usarRecorte(
  page: Page,
  {
    completa = false,
    detectada,
    siguiente,
  }: {
    completa?: boolean;
    detectada?: boolean;
    /** Hay otra foto en cola: el paso sigue abierto con este título. */
    siguiente?: string;
  } = {},
) {
  const paso = pasoRecorte(page);
  await expect(paso).toBeVisible({ timeout: 20_000 });
  const usar = paso.getByRole("button", { name: "Usar así" });
  await expect(usar).toBeEnabled({ timeout: 20_000 });
  if (detectada === true) await expect(paso.getByText("Se encontró la hoja.")).toBeVisible();
  if (detectada === false) await expect(paso.getByText(/No se encontró la hoja/)).toBeVisible();
  if (completa) await paso.getByRole("button", { name: "Toda la foto" }).click();
  await usar.click();
  if (siguiente) await expect(paso.getByRole("heading")).toHaveText(siguiente, { timeout: 20_000 });
  else await expect(paso).toHaveCount(0, { timeout: 20_000 });
}

/** JPEG incrustado en la página `n` (desde 0) de un PDF armado por pdf-fotos.ts. */
export function jpegDePdf(pdf: Buffer, n = 0): Buffer {
  const t = pdf.toString("latin1");
  const re = /\/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g;
  let m: RegExpExecArray | null = null;
  for (let k = 0; k <= n; k++) m = re.exec(t);
  if (!m) throw new Error("El PDF no tiene esa página JPEG");
  const inicio = m.index + m[0].length;
  return pdf.subarray(inicio, inicio + Number(m[1]));
}

export interface RevisionDocumento {
  ancho: number;
  alto: number;
  /** Píxeles del contorno (a 1.5 % del borde) con el color oscuro de la mesa. */
  bordeOscuro: number;
  contorno: number;
  /** Celdas de la cuadrícula cuyo centro tiene su color (tolerancia por canal). */
  celdasEnSuLugar: number;
  celdas: number;
}

/**
 * Pinta el JPEG guardado y revisa que sea SOLO el documento, enderezado: el contorno es papel
 * (no la mesa) y cada celda de la cuadrícula está donde debe en la imagen rectangular.
 */
export async function revisarDocumento(page: Page, jpeg: Buffer): Promise<RevisionDocumento> {
  return page.evaluate(
    async ({ b64, COLUMNAS, FILAS }) => {
      const img = new Image();
      img.src = `data:image/jpeg;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const x = c.getContext("2d")!;
      x.drawImage(img, 0, 0);
      const w = c.width;
      const h = c.height;
      const d = x.getImageData(0, 0, w, h).data;
      const px = (a: number, b: number) => {
        const k = (Math.round(b) * w + Math.round(a)) * 4;
        return [d[k], d[k + 1], d[k + 2]];
      };
      let bordeOscuro = 0;
      let contorno = 0;
      const mx = Math.max(2, Math.round(w * 0.015));
      const my = Math.max(2, Math.round(h * 0.015));
      for (let a = mx; a < w - mx; a += 4) {
        for (const b of [my, h - 1 - my]) {
          contorno++;
          const [r, g, bl] = px(a, b);
          if (r < 90 && g < 90 && bl < 90) bordeOscuro++;
        }
      }
      for (let b = my; b < h - my; b += 4) {
        for (const a of [mx, w - 1 - mx]) {
          contorno++;
          const [r, g, bl] = px(a, b);
          if (r < 90 && g < 90 && bl < 90) bordeOscuro++;
        }
      }
      let celdasEnSuLugar = 0;
      for (let i = 0; i < COLUMNAS; i++) {
        for (let j = 0; j < FILAS; j++) {
          const u = 0.1 + (0.8 * (i + 0.5)) / COLUMNAS;
          const v = 0.1 + (0.6 * (j + 0.5)) / FILAS;
          const [r, g, b] = px(u * (w - 1), v * (h - 1));
          const e = [60 + 70 * i, 50 + 45 * j, 190 - 50 * i];
          if (Math.abs(r - e[0]) < 45 && Math.abs(g - e[1]) < 45 && Math.abs(b - e[2]) < 45)
            celdasEnSuLugar++;
        }
      }
      return {
        ancho: w,
        alto: h,
        bordeOscuro,
        contorno,
        celdasEnSuLugar,
        celdas: COLUMNAS * FILAS,
      };
    },
    { b64: jpeg.toString("base64"), COLUMNAS, FILAS },
  );
}

export interface RevisionPdf {
  pagina: { w: number; h: number };
  imagen: { ancho: number; alto: number };
  /** Píxeles casi blancos (≥ 245) en el anillo exterior de 2 px de la página renderizada. */
  blancosEnBorde: number;
  anillo: number;
}

/**
 * Página `n` del PDF: su MediaBox contra la imagen que lleva, y la página RENDERIZADA (pdftoppm)
 * revisada en su borde: sin relleno blanco, el borde de la página es el borde del documento.
 */
export async function revisarPdf(page: Page, pdf: Buffer, n = 0): Promise<RevisionPdf> {
  const cajas = [...pdf.toString("latin1").matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)];
  const caja = cajas[n];
  if (!caja) throw new Error("El PDF no tiene esa página");
  const dir = mkdtempSync(join(tmpdir(), "revisar-pdf-"));
  writeFileSync(join(dir, "d.pdf"), pdf);
  execFileSync("pdftoppm", [
    "-png",
    "-r",
    "50",
    "-f",
    String(n + 1),
    "-l",
    String(n + 1),
    "-singlefile",
    join(dir, "d.pdf"),
    join(dir, "p"),
  ]);
  const png = readFileSync(join(dir, "p.png")).toString("base64");
  const jpeg = jpegDePdf(pdf, n).toString("base64");
  const r = await page.evaluate(
    async ({ png, jpeg }) => {
      const cargar = async (src: string) => {
        const i = new Image();
        i.src = src;
        await i.decode();
        return i;
      };
      const foto = await cargar(`data:image/jpeg;base64,${jpeg}`);
      const pag = await cargar(`data:image/png;base64,${png}`);
      const c = document.createElement("canvas");
      c.width = pag.naturalWidth;
      c.height = pag.naturalHeight;
      const x = c.getContext("2d")!;
      x.drawImage(pag, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let blancos = 0;
      let anillo = 0;
      for (let y = 0; y < c.height; y++) {
        for (let k = 0; k < c.width; k++) {
          if (y > 1 && y < c.height - 2 && k > 1 && k < c.width - 2) continue;
          anillo++;
          const i = (y * c.width + k) * 4;
          if (d[i] >= 245 && d[i + 1] >= 245 && d[i + 2] >= 245) blancos++;
        }
      }
      return {
        imagen: { ancho: foto.naturalWidth, alto: foto.naturalHeight },
        blancosEnBorde: blancos,
        anillo,
      };
    },
    { png, jpeg },
  );
  return { pagina: { w: Number(caja[1]), h: Number(caja[2]) }, ...r };
}

/** El PDF no tiene margen: página = imagen y su borde es documento, no relleno blanco. */
export async function pdfSinMargen(page: Page, pdf: Buffer, n = 0) {
  const r = await revisarPdf(page, pdf, n);
  expect(r.pagina.w / r.pagina.h, JSON.stringify(r)).toBeCloseTo(r.imagen.ancho / r.imagen.alto, 3);
  expect(r.blancosEnBorde, JSON.stringify(r)).toBe(0);
  return r;
}

/**
 * «Agregar evidencia» (p9): los botones de foto de un pendiente abren primero «Tomar foto» o
 * «Elegir de la galería». Elige la cámara (el selector de archivo se abre en ese toque).
 */
export async function elegirCamara(page: Page) {
  const hoja = page.getByRole("dialog", { name: "Agregar evidencia" });
  await hoja.getByRole("button", { name: "Tomar foto", exact: true }).click();
}
