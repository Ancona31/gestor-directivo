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
 * El nombre de quien entró, abajo en la barra lateral, se recorta con «…» a propósito según lo largo que
 * sea (completo al pasar el cursor y para lectores): solo ese elemento no cuenta como recorte.
 * Con `selector`, mira solo ese bloque (si existe).
 */
export async function colisiones(page: Page, selector?: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const fallas: string[] = [];
    const dialogos = [...document.querySelectorAll<HTMLElement>("dialog[open]")].filter(
      (d) => !d.inert,
    );
    // Con `selector`: solo ese bloque (la pantalla de un paquete dentro del marco de la app).
    const propio = selector ? document.querySelector<HTMLElement>(selector) : null;
    const raiz: HTMLElement =
      propio ?? dialogos[dialogos.length - 1] ?? document.querySelector("main") ?? document.body;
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
      if (el.matches("nav[aria-label='Secciones'] a[aria-label$=': Mi acceso'] b")) continue;
      const e = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 1 && e.overflowX !== "visible")
        fallas.push(`recortado: «${el.textContent?.trim().slice(0, 50)}»`);
      if (e.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1)
        fallas.push(`con puntos suspensivos: «${el.textContent?.trim().slice(0, 50)}»`);
    }
    // Una palabra tapada por una barra fija o pegada (la barra de pestañas, el encabezado al
    // desplazar) o por una capa que se abre encima (`data-capa-encima`: el cajón de la cola de la
    // mesa y su velo) no se ve: no cuenta como encimada.
    const fija = (el: Element | null) => {
      for (let x = el; x; x = x.parentElement) {
        const p = getComputedStyle(x).position;
        if (p === "fixed" || p === "sticky" || x.hasAttribute("data-capa-encima")) return x;
      }
      return null;
    };
    // Fuera de la parte visible de un contenedor que desplaza (el cuerpo de una hoja): no se ve.
    const escondida = (padre: HTMLElement, r: DOMRect) => {
      for (let x = padre.parentElement; x; x = x.parentElement) {
        const e = getComputedStyle(x);
        if (e.overflowX === "visible" && e.overflowY === "visible") continue;
        const c = x.getBoundingClientRect();
        const cy = r.top + r.height / 2;
        const cx = r.left + r.width / 2;
        if (cy < c.top || cy > c.bottom || cx < c.left || cx > c.right) return true;
      }
      return false;
    };
    // De una palabra que asoma a medias en el borde de un contenedor que desplaza, solo la parte que se ve.
    const loQueSeVe = (padre: HTMLElement, r: DOMRect) => {
      let { top, bottom } = r;
      for (let x = padre.parentElement; x; x = x.parentElement) {
        const e = getComputedStyle(x);
        if (e.overflowX === "visible" && e.overflowY === "visible") continue;
        const c = x.getBoundingClientRect();
        top = Math.max(top, c.top);
        bottom = Math.min(bottom, c.bottom);
      }
      return new DOMRect(r.left, top, r.width, Math.max(0, bottom - top));
    };
    // Lo pegado de una caja que se desplaza por dentro (encabezados de día y columna de turnos del
    // tablero): al desplazarla, lo de abajo pasa por debajo y puede quedar tapado solo en parte.
    const desplazada = (barra: Element) => {
      for (let x = barra.parentElement; x; x = x.parentElement) {
        const e = getComputedStyle(x);
        if (e.overflowX === "visible" && e.overflowY === "visible") continue;
        return x.scrollLeft > 0 || x.scrollTop > 0;
      }
      return false;
    };
    const tapadaEn = (padre: HTMLElement, x: number, y: number, soloDesplazada: boolean) => {
      const arriba = document.elementFromPoint(x, y);
      if (!arriba || padre.contains(arriba) || arriba.contains(padre)) return false;
      const barra = fija(arriba);
      if (!barra || barra.contains(padre)) return false;
      return (
        !soloDesplazada || (getComputedStyle(barra).position === "sticky" && desplazada(barra))
      );
    };
    const tapada = (padre: HTMLElement, r: DOMRect) => {
      if (escondida(padre, r)) return true;
      if (tapadaEn(padre, r.left + r.width / 2, r.top + r.height / 2, false)) return true;
      // Tapada en parte por algo pegado de una caja ya desplazada (no es un choque: pasa por debajo).
      const m = 1;
      return [
        [r.left + m, r.top + m],
        [r.right - m, r.top + m],
        [r.left + m, r.bottom - m],
        [r.right - m, r.bottom - m],
      ].some(([x, y]) => tapadaEn(padre, x, y, true));
    };
    // Una casilla de una línea con más texto del que cabe: lo escrito se corta.
    for (const c of raiz.querySelectorAll<HTMLInputElement>(
      "input[type='text'], input:not([type])",
    )) {
      if (fuera(c) || !visible(c)) continue;
      if (c.value && c.scrollWidth > c.clientWidth + 1)
        fallas.push(`casilla recortada: «${c.value.slice(0, 50)}»`);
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
        if (r0.bottom <= 0 || r0.top >= window.innerHeight || tapada(padre, r0)) continue;
        // Dos rectángulos en renglones distintos: la palabra se partió.
        if (rects.some((r) => Math.abs(r.top - r0.top) > r0.height / 2))
          fallas.push(`palabra partida: «${m[0]}»`);
        cajas.push({ texto: m[0], r: loQueSeVe(padre, r0) });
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
  }, selector ?? null);
}
