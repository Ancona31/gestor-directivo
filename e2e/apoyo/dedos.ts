import type { Locator, Page } from "@playwright/test";

/**
 * Dedos de verdad (eventos táctiles del navegador, no sintéticos): deslizar, pellizcar y tocar dos
 * veces. Solo Chromium.
 */
export interface PuntoDedo {
  x: number;
  y: number;
}

export async function dedosEn(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const manda = (type: "touchStart" | "touchMove" | "touchEnd", puntos: PuntoDedo[]) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: puntos.map((p, id) => ({ x: p.x, y: p.y, id })),
    });
  const entre = (a: PuntoDedo, b: PuntoDedo, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  return {
    manda,
    /** Un dedo de `a` a `b`. Con `quieto`, se detiene antes de soltar (sin inercia). */
    async deslizar(a: PuntoDedo, b: PuntoDedo, { pasos = 8, quieto = false, soltar = true } = {}) {
      await manda("touchStart", [a]);
      for (let i = 1; i <= pasos; i++) {
        await manda("touchMove", [entre(a, b, i / pasos)]);
        await page.waitForTimeout(12);
      }
      if (quieto) {
        await page.waitForTimeout(160);
        await manda("touchMove", [b]);
      }
      if (soltar) await manda("touchEnd", []);
    },
    /** Dos dedos alrededor de `centro`, de una separación a otra. */
    async pellizcar(centro: PuntoDedo, de: number, a: number, pasos = 10) {
      const par = (d: number) => [
        { x: centro.x - d / 2, y: centro.y },
        { x: centro.x + d / 2, y: centro.y },
      ];
      await manda("touchStart", [par(de)[0]]);
      await manda("touchStart", par(de));
      for (let i = 1; i <= pasos; i++) {
        await manda("touchMove", par(de + ((a - de) * i) / pasos));
        await page.waitForTimeout(12);
      }
      await manda("touchEnd", []);
    },
    async tocar(p: PuntoDedo) {
      await manda("touchStart", [p]);
      await manda("touchEnd", []);
    },
    async tocarDosVeces(p: PuntoDedo) {
      await this.tocar(p);
      await page.waitForTimeout(80);
      await this.tocar(p);
    },
  };
}

/** Un punto dentro de un elemento, por fracción de su caja. */
export async function puntoDe(l: Locator, fx = 0.5, fy = 0.5): Promise<PuntoDedo> {
  const c = await l.boundingBox();
  if (!c) throw new Error("no se ve");
  return { x: c.x + c.width * fx, y: c.y + c.height * fy };
}
