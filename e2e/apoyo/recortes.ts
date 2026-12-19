import type { Page } from "@playwright/test";

/**
 * Regla del dueño para la mesa de la colegiada: cero texto recortado. Devuelve cada elemento con
 * texto que no se ve completo dentro de `selector` (y de la hoja o diálogo abierto):
 *  - con renglones limitados (`line-clamp`), o en «…» porque no cabe (`text-overflow`);
 *  - que oculta lo que le sobra (`overflow` oculto o recortado) y su texto pide más ancho que su
 *    caja, o su texto propio pide más alto.
 * Se salta lo oculto a lectores (aria-hidden), lo solo para lectores (sr-only) y los iconos.
 */
export async function recortes(page: Page, selector: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const fallas: string[] = [];
    const raices = [
      ...document.querySelectorAll<HTMLElement>(selector),
      ...[...document.querySelectorAll<HTMLElement>("dialog[open]")].filter((d) => !d.inert),
    ];
    const fuera = (el: Element) => Boolean(el.closest("[aria-hidden='true'], .sr-only, svg"));
    const visible = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const e = getComputedStyle(el);
      return r.width > 2 && r.height > 2 && e.visibility !== "hidden" && e.display !== "none";
    };
    const oculta = (v: string) => v === "hidden" || v === "clip";
    const vistos = new Set<Element>();
    for (const raiz of raices)
      for (const el of [raiz, ...raiz.querySelectorAll<HTMLElement>("*")]) {
        if (vistos.has(el)) continue;
        vistos.add(el);
        if (fuera(el) || !visible(el)) continue;
        const texto = el.textContent?.replace(/\s+/g, " ").trim() ?? "";
        if (!texto) continue;
        const e = getComputedStyle(el);
        const corto = `«${texto.slice(0, 60)}»`;
        const clamp = e.getPropertyValue("-webkit-line-clamp") || e.getPropertyValue("line-clamp");
        if (clamp && clamp !== "none") fallas.push(`renglones limitados (${clamp}): ${corto}`);
        if (e.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1)
          fallas.push(`puntos suspensivos: ${corto}`);
        if (oculta(e.overflowX) && el.scrollWidth > el.clientWidth + 1)
          fallas.push(`recortado a lo ancho: ${corto}`);
        // A lo alto solo cuenta el texto propio (una caja que guarda una lista que se desplaza por
        // dentro, como el cuerpo de una hoja, no recorta nada).
        const propio = [...el.childNodes].some(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
        );
        if (propio && oculta(e.overflowY) && el.scrollHeight > el.clientHeight + 1)
          fallas.push(`recortado a lo alto: ${corto}`);
      }
    return fallas;
  }, selector);
}
