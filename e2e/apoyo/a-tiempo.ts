import { test, type Browser } from "@playwright/test";

/**
 * Pruebas que miden a cuántos ms cae un toque. La app cuenta 600 desde que pinta el cambio, unos 3 a 12 ms antes de que
 * la prueba lo vea; y el toque llega 23 a 52 después de lo pedido. Pedir 540 caía justo en el corte: unas veces antes y
 * otras después, sin que la app hiciera nada distinto (medido con su propia hora: todo lo de menos de 600 se frenó y
 * todo lo de 600 o más contó). Por eso se pide 500, y lo que caiga fuera de la ventana no se juzga.
 */
const LIMITE_MS = 575;
const VECES = 3;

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
