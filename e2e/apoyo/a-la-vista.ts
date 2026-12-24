import type { Page } from "@playwright/test";

/** Lo de un paciente que se ve en la pantalla (no lo que sigue en el DOM, tapado u oculto). */
export interface ALaVista {
  nombres: number;
  fotos: number;
}

/**
 * Anota cada cambio de lo que se ve de `nombre`, cuadro por cuadro, desde dentro de la página: con una
 * navegación en camino Playwright no puede preguntar. Devuelve cómo leer lo último.
 */
export async function vigilarALaVista(page: Page, nombre: string): Promise<() => ALaVista | null> {
  let ultimo: ALaVista | null = null;
  page.on("console", (m) => {
    const [, dicho] = /^a-la-vista (.+)$/.exec(m.text()) ?? [];
    if (dicho) ultimo = JSON.parse(dicho) as ALaVista;
  });
  await page.evaluate((n) => {
    const seVe = (x: Element | null) =>
      Boolean(x?.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
    let antes = "";
    const mirar = () => {
      const textos = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let nombres = 0;
      while (textos.nextNode()) {
        const t = textos.currentNode;
        // En una fila angosta el nombre va partido en dos: lo que se ve y el resto (NombrePaciente).
        const nombre = t.parentElement?.closest("[data-nombre-paciente]") ?? t;
        if (nombre.textContent?.includes(n) && seVe(t.parentElement)) nombres += 1;
      }
      const fotos = [
        ...document.querySelectorAll('dialog img[src^="blob:"], dialog img[src^="data:"]'),
      ].filter(seVe).length;
      const ahora = JSON.stringify({ nombres, fotos });
      if (ahora !== antes) console.info(`a-la-vista ${ahora}`);
      antes = ahora;
      requestAnimationFrame(mirar);
    };
    mirar();
  }, nombre);
  return () => ultimo;
}

/** La carga completa de `/desbloquear` tarda (mala red). Cuenta cuántas veces se pidió. */
export async function desbloqueoLento(page: Page, ms = 3_000): Promise<() => number> {
  let cargas = 0;
  await page.route(/\/desbloquear(\?|$)/, async (ruta) => {
    if (ruta.request().isNavigationRequest()) {
      cargas += 1;
      await new Promise((r) => setTimeout(r, ms));
    }
    await ruta.continue().catch(() => undefined);
  });
  return () => cargas;
}
