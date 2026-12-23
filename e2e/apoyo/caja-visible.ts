import { expect, type Locator } from "@playwright/test";

/**
 * La caja de un elemento, ya que se ve. La pantalla llega por partes y oculta: puede tener ya sus
 * atributos (`toHaveCount`, `toHaveAttribute` pasan) y todavía ninguna medida.
 */
export async function cajaVisible(l: Locator) {
  await expect(l).toBeVisible();
  return (await l.boundingBox())!;
}
