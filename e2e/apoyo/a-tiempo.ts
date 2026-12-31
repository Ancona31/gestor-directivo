import { test, type Browser, type Page } from "@playwright/test";

/**
 * Pruebas que miden a cuántos ms cae un toque. La app cuenta desde que pinta el cambio hasta que cae el dedo, aunque lo
 * atienda después. La prueba ve el cambio un cuadro más tarde (3 a 12 ms, o 60 con la máquina cargada), así que cuenta
 * desde el cuadro anterior, cuando todavía no había cambiado: lo que cae antes del límite de verdad cayó antes, y la
 * app lo tiene que frenar. Lo que caiga fuera de la ventana no se juzga. Por eso se pide 500 y no más.
 */
const LIMITE_MS = 595;
const VECES = 3;

/** En la página. Va antes de la sonda de cada prueba, para que en cada cuadro corra primero. */
export type Medidor = {
  /** Se acaba de ver el cambio. */
  marcar: () => number;
  visto: number;
  /** Cuándo cayó el dedo de ese clic, contado desde el cambio. */
  aLos: (clic: Event) => number;
};
/**
 * `tarda`: el cuadro en que cambia la lista tarda esos ms en pintarse, y se cuenta desde que se ve. Es cuando se va un
 * `renglon` o, con `texto`, cuando uno ya lo dice.
 */
export const ponerMedidor = (
  page: Page,
  {
    tarda = 0,
    renglon = "li",
    texto = "",
  }: { tarda?: number; renglon?: string; texto?: string } = {},
) =>
  page.evaluate(
    ([tarda, renglon, texto]) => {
      const w = window as unknown as { medidor: Medidor; unDedo?: number };
      let [anterior, este, desde] = [performance.now(), performance.now(), 0];
      const cuadro = () => {
        [anterior, este] = [este, performance.now()];
        requestAnimationFrame(cuadro);
      };
      requestAnimationFrame(cuadro);
      window.addEventListener("pointerdown", (e) => (w.unDedo = e.timeStamp), true);
      w.medidor = {
        visto: 0,
        marcar: () => {
          w.medidor.visto = performance.now();
          desde = tarda ? w.medidor.visto : anterior;
          return w.medidor.visto;
        },
        aLos: (clic) => (w.unDedo ?? clic.timeStamp) - desde,
      };
      if (!tarda) return;
      const m = new MutationObserver((c) => {
        const suyo = (n: Node) =>
          n instanceof Element && (n.matches(renglon) || !!n.querySelector(renglon));
        const cambio = texto
          ? [...document.querySelectorAll(renglon)].some((r) => r.textContent!.includes(texto))
          : c.some((x) => [...x.removedNodes].some(suyo));
        if (!cambio) return;
        m.disconnect();
        const fin = performance.now() + tarda;
        while (performance.now() < fin);
      });
      m.observe(document.body, { subtree: true, childList: true, characterData: true });
    },
    [tarda, renglon, texto] as const,
  );

/**
 * El dedo cae `ms` después del cambio con la pantalla trabada: la app lo atiende `trabada` ms más tarde. Baja y sube de
 * verdad, sin esperar a que la página conteste.
 */
export async function tocarTrabada(
  page: Page,
  [x, y]: readonly [number, number],
  { ms, trabada, dedo }: { ms: number; trabada: number; dedo: boolean },
) {
  const cdp = await page.context().newCDPSession(page);
  const yaCasi = new Promise<void>((listo) => void page.exposeFunction("yaCasi", listo));
  await page.evaluate(
    ([ms, trabada]) => {
      const w = window as unknown as { medidor: Medidor; yaCasi: () => void };
      const ANTES = 30;
      const mirar = () => {
        const { visto } = w.medidor;
        if (!visto || performance.now() - visto < ms - ANTES)
          return void requestAnimationFrame(mirar);
        w.yaCasi();
        const fin = performance.now() + ANTES + trabada;
        while (performance.now() < fin);
      };
      mirar();
    },
    [ms, trabada] as const,
  );
  await yaCasi;
  const raton = { x, y, button: "left", clickCount: 1 } as const;
  await Promise.all(
    dedo
      ? [
          cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }),
          cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }),
        ]
      : [
          cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }),
          cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...raton }),
          cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...raton }),
        ],
  );
}

class FueraDeVentana extends Error {}

/** `cayo`: a cuánto del cambio llegó de verdad. `limite`: el de lo propio es menor. */
export function exigirATiempo(ms: number, cayo: number, limite = LIMITE_MS) {
  if (ms < 600 && !(cayo < limite))
    throw new FueraDeVentana(
      `Medición no válida: se pidió el toque a los ${ms} ms y cayó a los ${Math.round(cayo)} (límite, ${limite}). No dice nada de la app.`,
    );
}

/** Si el toque cayó fuera de su ventana, mide otra vez desde cero; a la tercera falla como «no válida». Lo demás, a la primera. */
export async function repetirSiCaeFuera(
  medir: () => Promise<void>,
  alRepetir: (porque: string) => Promise<void>,
) {
  for (let vez = 1; ; vez++)
    try {
      return await medir();
    } catch (error) {
      if (!(error instanceof FueraDeVentana) || vez === VECES) throw error;
      await alRepetir(error.message);
    }
}

/** Una prueba que mide a cuánto cae un toque. */
export function medida(titulo: string, cuerpo: (a: { browser: Browser }) => Promise<void>) {
  test(titulo, ({ browser }) =>
    repetirSiCaeFuera(
      () => cuerpo({ browser }),
      async (porque) => {
        test.info().annotations.push({ type: "medición repetida", description: porque });
        for (const c of browser.contexts()) await c.close();
      },
    ),
  );
}
