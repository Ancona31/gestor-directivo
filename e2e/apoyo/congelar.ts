import { expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * Congelar animaciones de la Web Animations API para mirar un cuadro intermedio (datos
 * ficticios). Antes de cargar la página se envuelve Element.prototype.animate: mientras
 * window.__congelar sea true, cada animación nueva nace en pausa y queda en window.__animaciones.
 * Luego `irA(ms)` pone TODAS esas animaciones en el mismo instante. Así se ve exactamente lo que
 * el compositor pintaría en ese momento (también la pantalla que sale), sin depender del ritmo
 * de la máquina de pruebas.
 */
export async function prepararCongelado(ctx: BrowserContext) {
  await ctx.addInitScript(() => {
    const w = window as unknown as { __congelar?: boolean; __animaciones: Animation[] };
    w.__animaciones = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function (
      this: Element,
      ...a: Parameters<Element["animate"]>
    ): Animation {
      const an = original.apply(this, a);
      if (w.__congelar) {
        an.pause();
        an.currentTime = 0;
        w.__animaciones.push(an);
      }
      return an;
    };
  });
}

/** A partir de aquí, toda animación nueva nace en pausa. */
export async function congelar(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __congelar?: boolean; __animaciones: Animation[] };
    w.__animaciones = [];
    w.__congelar = true;
  });
}

/** Espera a que existan al menos `n` animaciones congeladas (el cambio ya arrancó). */
export async function esperarAnimaciones(page: Page, n = 2) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __animaciones: Animation[] }).__animaciones.filter(
            (a) => a.playState === "paused",
          ).length,
      ),
    )
    .toBeGreaterThanOrEqual(n);
}

/** Pone todas las animaciones congeladas en el instante `ms` (sin pasar de su duración). */
export async function irA(page: Page, ms: number) {
  await page.evaluate((t) => {
    for (const a of (window as unknown as { __animaciones: Animation[] }).__animaciones) {
      if (a.playState !== "paused") continue;
      const d = Number(a.effect?.getTiming().duration ?? 0);
      a.currentTime = Math.min(t, Math.max(0, d - 0.01));
    }
  }, ms);
  // Dos cuadros para que el estilo animado llegue a la pantalla.
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))),
  );
}

/** Suelta todo: las animaciones terminan y las nuevas vuelven a correr solas. */
export async function soltar(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __congelar?: boolean; __animaciones: Animation[] };
    w.__congelar = false;
    for (const a of w.__animaciones) if (a.playState === "paused") a.finish();
    w.__animaciones = [];
  });
}

/** Duración más larga de las animaciones congeladas (ms). */
export async function duracionCongelada(page: Page): Promise<number> {
  return page.evaluate(() =>
    Math.max(
      0,
      ...(window as unknown as { __animaciones: Animation[] }).__animaciones.map((a) =>
        Number(a.effect?.getTiming().duration ?? 0),
      ),
    ),
  );
}

/**
 * Textos legibles dentro de `raiz` en este instante: cada pantalla de paso ([data-paso], la que
 * entra y la que sale) con su opacidad efectiva (producto de la de sus ancestros) y si se ve
 * dentro del escenario. Además cuántos botones con el nombre dado se ven a la vez.
 */
export async function legibles(page: Page, nombreBoton: string) {
  return page.evaluate((nombre) => {
    const efectiva = (el: Element | null) => {
      let o = 1;
      for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.visibility === "hidden" || cs.display === "none") return 0;
        o *= Number(cs.opacity);
      }
      return o;
    };
    const dialogo = document.querySelector("dialog[open]");
    if (!dialogo) return { pantallas: [], botones: 0 };
    const pantallas = Array.from(dialogo.querySelectorAll<HTMLElement>("[data-paso]"))
      .filter((n) => !n.hasAttribute("data-pie"))
      .map((n) => {
        const r = n.getBoundingClientRect();
        const caja = n.parentElement!.getBoundingClientRect();
        const ancho = Math.max(0, Math.min(r.right, caja.right) - Math.max(r.left, caja.left));
        const titulo = n.querySelector("[data-pregunta]")?.textContent?.trim() ?? "";
        return {
          titulo,
          saliente: n.hasAttribute("data-saliente"),
          opacidad: Number(efectiva(n).toFixed(3)),
          visibleAncho: Math.round(ancho),
        };
      });
    const botones = Array.from(dialogo.querySelectorAll("button")).filter((b) => {
      if (b.textContent?.trim() !== nombre) return false;
      const r = b.getBoundingClientRect();
      return r.width > 0 && efectiva(b) >= 0.15;
    }).length;
    return { pantallas, botones };
  }, nombreBoton);
}
