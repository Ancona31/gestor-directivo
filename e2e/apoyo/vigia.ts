import { expect, type Page } from "@playwright/test";

/**
 * Vigía de lo que se ve: mira CADA documento desde antes de su primer pintado (`addInitScript`), en
 * cada cambio y en cada cuadro, y avisa a la prueba al instante. Lo visto se guarda aquí, fuera de la
 * página: sobrevive a las cargas completas (el bloqueo recarga) y a «atrás».
 */

interface Revision {
  /** El documento: cambia con cada carga completa. */
  documento: number;
  ruta: string;
}

export interface Vigia {
  /** Dónde se vio el texto desde `desdeAhora` (o desde que se puso). */
  visto: () => string[];
  /** Olvida lo visto y lo revisado: empieza otra parte de la prueba. */
  desdeAhora: () => void;
  /** Falla si no miró el documento que está abierto, en la pantalla que está abierta. */
  exigirQueMiro: () => Promise<void>;
}

/** Ponlo antes de abrir la primera pantalla. */
export async function ponerVigia(page: Page, texto: string): Promise<Vigia> {
  let visto: string[] = [];
  let revisiones: Revision[] = [];
  await page.exposeFunction("__vigiaVio", (ruta: string) => void visto.push(ruta));
  await page.exposeFunction("__vigiaMiro", (r: Revision) => void revisiones.push(r));
  await page.addInitScript((buscado) => {
    if (window.top !== window) return;
    const w = window as unknown as {
      __vigiaVio: (ruta: string) => void;
      __vigiaMiro: (r: { documento: number; ruta: string }) => void;
    };
    let ultimoAviso = -Infinity;
    const mirar = () => {
      if (!document.body) return;
      // `innerText`: solo lo que se ve (no lo que Next guarda oculto).
      if (document.body.innerText.includes(buscado)) w.__vigiaVio(location.pathname);
      if (performance.now() - ultimoAviso < 100) return;
      ultimoAviso = performance.now();
      w.__vigiaMiro({ documento: performance.timeOrigin, ruta: location.pathname });
    };
    new MutationObserver(mirar).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    const cadaCuadro = () => {
      mirar();
      requestAnimationFrame(cadaCuadro);
    };
    cadaCuadro();
  }, texto);
  return {
    visto: () => [...visto],
    desdeAhora: () => {
      visto = [];
      revisiones = [];
    },
    exigirQueMiro: async () => {
      const aqui = await page.evaluate(() => ({
        documento: performance.timeOrigin,
        ruta: location.pathname,
      }));
      await expect(() =>
        expect(revisiones, "el vigía no miró esta pantalla").toContainEqual(aqui),
      ).toPass({ timeout: 5_000 });
    },
  };
}
