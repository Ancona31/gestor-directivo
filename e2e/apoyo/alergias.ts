import { expect, type Locator, type Page } from "@playwright/test";
import { cajaVisible } from "./caja-visible";
import { quieto } from "./mi-servicio-bloques";

export const marca = (raiz: Locator) => raiz.locator(".aqx:visible");
export const icono = (raiz: Locator) => marca(raiz).locator("[data-burbuja-disparador]");
export const abierta = (page: Page) => page.locator("[data-burbuja]:visible");
export const tocar = async (page: Page, l: Locator) => {
  await expect(l).toBeVisible();
  await l.scrollIntoViewIfNeeded();
  const b = await cajaVisible(l);
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  if (page.viewportSize()!.width < 700) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
};

/**
 * Cada burbuja contra los textos y marcas de verdad de su tarjeta, su zona de toque, y la tarjeta con y
 * sin burbuja: ni la tarjeta ni un texto, etiqueta o marca suya cambian de lugar o de tamaño.
 */
export async function revisar(page: Page, donde: string, minimo: number) {
  await quieto(page);
  const r = await page.evaluate(() => {
    const CAJA = "button:not([data-burbuja-disparador]), a, header, dd, [role='group']";
    const MARCAS =
      "svg, button, .ms-tag, .qt-pil, .qt-tar-m, .mesa-mk i, .mesa-glifo, .mesa-bl-comp, .mesa-bl-ic, .po-mk";
    const burbujas = [...document.querySelectorAll<HTMLElement>(".aqx")].filter(
      (x) => x.getBoundingClientRect().width > 0,
    );
    const textos = (caja: Element) => {
      const out: { t: string; r: DOMRect }[] = [];
      const w = document.createTreeWalker(caja, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!n.nodeValue?.trim() || n.parentElement?.closest(".aqx, .sr-only")) continue;
        const g = document.createRange();
        g.selectNodeContents(n);
        for (const x of g.getClientRects()) if (x.width) out.push({ t: n.nodeValue.trim(), r: x });
      }
      return out;
    };
    const fallas: string[] = [];
    const cajas = burbujas.map((b) => b.parentElement!.closest<HTMLElement>(CAJA)!);
    burbujas.forEach((b, i) => {
      const dibujo = b.querySelector("[role='img'] > span, .aqx-d")!.getBoundingClientRect();
      const alto = b.dataset.lugar === "esquina" && !cajas[i].hasAttribute("data-grande") ? 16 : 18;
      if (Math.abs(dibujo.height - alto) > 0.6) fallas.push(`mide ${dibujo.height}`);
      const quien = textos(cajas[i])
        .map((x) => x.t)
        .join(" ")
        .slice(0, 40);
      const ocupa = [
        // Tampoco los de las tarjetas de junto.
        ...cajas.filter((c) => c === cajas[i] || !cajas[i].closest("dialog")).flatMap(textos),
        ...[...cajas[i].querySelectorAll(MARCAS)]
          .filter((x) => !x.closest(".aqx"))
          .map((x) => ({ t: `marca ${x.getAttribute("class")}`, r: x.getBoundingClientRect() })),
      ];
      for (const { t, r } of ocupa) {
        const x = Math.min(r.right, dibujo.right) - Math.max(r.left, dibujo.left);
        const y = Math.min(r.bottom, dibujo.bottom) - Math.max(r.top, dibujo.top);
        if (x > 0.3 && y > 0.3)
          fallas.push(`«${quien}»: encima de «${t}» (${x.toFixed(1)}×${y.toFixed(1)})`);
      }
      const zona = getComputedStyle(b.querySelector("[data-burbuja-disparador]")!, "::after");
      if (parseFloat(zona.width) < 43.5 || parseFloat(zona.height) < 43.5)
        fallas.push(
          `«${quien}»: se toca en ${zona.width} × ${zona.height} · ${b.getAttribute("style")}`,
        );
    });
    const en = (r: DOMRect) =>
      [r.left, r.top, r.width, r.height].map((n) => n.toFixed(1)).join(" ");
    const medir = () =>
      cajas.map((c) => [
        en(c.getBoundingClientRect()),
        ...textos(c).map((x) => `${x.t} ${en(x.r)}`),
        ...[...c.querySelectorAll(MARCAS)]
          .filter((x) => !x.closest(".aqx"))
          .map((x) => en(x.getBoundingClientRect())),
      ]);
    const con = medir();
    const oculta = document.createElement("style");
    oculta.textContent = ".aqx { display: none !important }";
    document.head.append(oculta);
    const sin = medir();
    oculta.remove();
    con.forEach((c, i) => {
      if (JSON.stringify(c) !== JSON.stringify(sin[i]))
        fallas.push(`«${cajas[i].textContent?.slice(0, 40)}»: cambia con la burbuja`);
    });
    return { n: burbujas.length, fallas };
  });
  expect.soft(r.fallas, donde).toEqual([]);
  expect.soft(r.n, donde).toBeGreaterThanOrEqual(minimo);
}
