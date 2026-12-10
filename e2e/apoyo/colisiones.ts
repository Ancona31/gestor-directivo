import type { Page } from "@playwright/test";

/**
 * Regla de colisiones del jefe (docs/especificacion/origen/acceso.md, 10 dic): a 360 y 390 px,
 * claro y oscuro, ningún texto se encima, se recorta ni se parte a media palabra. Mira lo que está
 * al frente (la hoja o el diálogo abierto, o `main` si no hay) y devuelve lo que falle:
 *  - recortado: el texto pide más ancho que su caja y la caja lo oculta (o lo deja en «…»);
 *  - palabra partida: una palabra que ocupa dos renglones;
 *  - encimados: dos palabras visibles cuyas cajas se cruzan;
 *  - la página se sale a lo ancho.
 * Se salta lo oculto a lectores (aria-hidden), lo solo para lectores (sr-only) y la hoja impresa.
 */
export async function colisiones(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const fallas: string[] = [];
    const dialogos = [...document.querySelectorAll<HTMLElement>("dialog[open]")].filter(
      (d) => !d.inert,
    );
    const raiz: HTMLElement =
      dialogos[dialogos.length - 1] ?? document.querySelector("main") ?? document.body;
    const fuera = (el: Element) =>
      Boolean(el.closest("[aria-hidden='true'], .sr-only, svg, [data-hoja-codigos]"));
    const visible = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const e = getComputedStyle(el);
      return r.width > 2 && r.height > 2 && e.visibility !== "hidden" && e.display !== "none";
    };
    // Recorte.
    for (const el of raiz.querySelectorAll<HTMLElement>("*")) {
      if (fuera(el) || !visible(el)) continue;
      const tieneTexto = [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
      );
      if (!tieneTexto) continue;
      const e = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 1 && e.overflowX !== "visible")
        fallas.push(`recortado: «${el.textContent?.trim().slice(0, 50)}»`);
      if (e.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1)
        fallas.push(`con puntos suspensivos: «${el.textContent?.trim().slice(0, 50)}»`);
    }
    // Palabras partidas y encimadas (solo las que se ven en la ventana).
    const cajas: { texto: string; r: DOMRect }[] = [];
    const recorrido = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    for (let n = recorrido.nextNode(); n; n = recorrido.nextNode()) {
      const texto = n.textContent ?? "";
      const padre = n.parentElement;
      if (!texto.trim() || !padre || fuera(padre) || !visible(padre)) continue;
      // Un campo de texto se mira por su caja, no por su contenido.
      if (padre.closest("textarea, input, option")) continue;
      for (const m of texto.matchAll(/\S+/g)) {
        const rango = document.createRange();
        rango.setStart(n, m.index);
        rango.setEnd(n, m.index + m[0].length);
        const rects = [...rango.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
        if (!rects.length) continue;
        const r0 = rects[0];
        if (r0.bottom <= 0 || r0.top >= window.innerHeight) continue;
        // Dos rectángulos en renglones distintos: la palabra se partió.
        if (rects.some((r) => Math.abs(r.top - r0.top) > r0.height / 2))
          fallas.push(`palabra partida: «${m[0]}»`);
        cajas.push({ texto: m[0], r: r0 });
      }
    }
    for (let i = 0; i < cajas.length; i++)
      for (let j = i + 1; j < cajas.length; j++) {
        const a = cajas[i].r;
        const b = cajas[j].r;
        const ancho = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const alto = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ancho > 1 && alto > 2)
          fallas.push(`encimados: «${cajas[i].texto}» y «${cajas[j].texto}»`);
      }
    if (document.documentElement.scrollWidth > window.innerWidth + 1)
      fallas.push(`la página se sale a lo ancho (${document.documentElement.scrollWidth}px)`);
    return fallas;
  });
}
