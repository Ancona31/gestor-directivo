import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Page } from "@playwright/test";
import sharp from "sharp";

/**
 * Captura para la documentación, en WebP de calidad alta (cierre de Acceso, punto 4: las PNG de
 * pantalla completa pesaban decenas de MB en el repo). `ruta` va sin extensión: se guarda
 * `<ruta>.webp`. Calidad 82: el texto se lee igual que en la PNG y pesa ~5 veces menos.
 */
export async function guardarCaptura(
  page: Page,
  ruta: string,
  opciones: { completa?: boolean } = {},
): Promise<void> {
  const png = await page.screenshot({ fullPage: opciones.completa ?? true });
  const webp = await sharp(png).webp({ quality: 82, effort: 6 }).toBuffer();
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(`${ruta}.webp`, webp);
}
