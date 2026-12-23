import type { Page } from "@playwright/test";

/**
 * Toques chicos: cada control visible debe responder en 44 × 44 px (su dibujo puede ser menor si su
 * área lo compensa). Se tantea el área de verdad con `elementFromPoint`, con el control al centro de
 * la ventana. Con `selector`, solo lo de ese bloque; sin él, la hoja abierta o `main`.
 */
export async function toquesChicos(page: Page, selector?: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const dialogos = [...document.querySelectorAll<HTMLElement>("dialog[open]")].filter(
      (d) => !d.inert,
    );
    const raiz: HTMLElement =
      (selector ? document.querySelector<HTMLElement>(selector) : null) ??
      dialogos.at(-1) ??
      document.querySelector("main") ??
      document.getElementById("contenido") ??
      document.body;
    const fallas: string[] = [];
    const y0 = window.scrollY;
    for (const el of raiz.querySelectorAll<HTMLElement>(
      "button, a[href], input, select, textarea, summary, [role='button']",
    )) {
      if (el.closest("[inert], [hidden]") || el.matches(":disabled, [type='file']")) continue;
      const etiqueta = el.matches("[type='radio'], [type='checkbox']") ? el.closest("label") : null;
      const blanco = etiqueta ?? el;
      const e = getComputedStyle(blanco);
      if (e.visibility === "hidden" || e.display === "none") continue;
      const r0 = blanco.getBoundingClientRect();
      if (r0.width < 2 || r0.height < 2) continue;
      // Un control dentro de otro (la burbuja de un renglón tocable): cuenta el de afuera.
      if (blanco.parentElement?.closest("button, a[href]")) continue;
      blanco.scrollIntoView({ block: "center", behavior: "instant" });
      const r = blanco.getBoundingClientRect();
      const x = Math.min(Math.max(r.left + r.width / 2, 22), window.innerWidth - 22);
      const y = r.top + r.height / 2;
      const da = (dx: number, dy: number) => {
        const t = document.elementFromPoint(x + dx, y + dy);
        return Boolean(t && (blanco.contains(t) || (el.id && t.closest(`label[for='${el.id}']`))));
      };
      const mide = (dx: number, dy: number) => {
        let n = 0;
        while (n < 22 && da(dx * n, dy * n)) n++;
        return n;
      };
      const alto = mide(0, -1) + mide(0, 1) - 1;
      const ancho = mide(-1, 0) + mide(1, 0) - 1;
      // Se mide a pasos de 1 px: 44 px entre píxeles puede dar 42.
      if (alto < 42 || ancho < 42)
        fallas.push(
          `${ancho}×${alto}: «${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40) || el.outerHTML.slice(0, 80)}»`,
        );
    }
    window.scrollTo({ top: y0, behavior: "instant" });
    return [...new Set(fallas)];
  }, selector ?? null);
}

/**
 * Con el teclado abierto (la ventana baja a `alto`), se enfoca cada campo: ninguno queda debajo de
 * la barra del formulario ni del encabezado.
 */
export async function camposTapados(page: Page, alto = 480): Promise<string[]> {
  const antes = page.viewportSize()!;
  await page.setViewportSize({ width: antes.width, height: alto });
  const fallas = await page.evaluate(async () => {
    const malos: string[] = [];
    const campos = [
      ...document.querySelectorAll<HTMLElement>(
        "#contenido :is(input:not([type='file'], [type='radio'], [type='checkbox']), select, textarea)",
      ),
    ].filter((c) => c.getClientRects().length && !c.closest("[inert]"));
    for (const c of campos) {
      c.blur();
      window.scrollTo({ top: 0, behavior: "instant" });
      c.focus();
      await new Promise((r) => setTimeout(r, 60));
      const r = c.getBoundingClientRect();
      for (const y of [r.top + 4, r.bottom - 4]) {
        const t = document.elementFromPoint(r.left + r.width / 2, y);
        if (!t || !(c.contains(t) || t.contains(c) || t.closest("label")?.contains(c)))
          malos.push(
            `${c.getAttribute("aria-label") ?? c.id}: tapado por ${t?.outerHTML.slice(0, 60) ?? "fuera de la ventana"}`,
          );
      }
    }
    return malos;
  });
  await page.setViewportSize(antes);
  return fallas;
}
