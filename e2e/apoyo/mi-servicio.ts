import { expect, type Locator, type Page } from "@playwright/test";

/**
 * «Mi servicio» con el tablero al frente (QY): «Por programar» es un cajón que se abre con su botón
 * (en el teléfono, el flotante de abajo) y se quita solo al sacar a un paciente.
 */
export async function abrirPorProgramar(page: Page) {
  await page.locator("[data-boton-por-programar]").filter({ visible: true }).first().click();
  await expect(page.locator("[data-cajon]")).toHaveAttribute("data-abierto", "");
  // Termina de entrar (se desliza 0.32 s) antes de medir sus renglones.
  await page.waitForTimeout(450);
}

/**
 * Con el botón del ratón ya apretado sobre `desde`: si está en el cajón, sale de él por la derecha
 * (el cajón se quita solo y deja libre el tablero).
 */
export async function salirDelCajon(page: Page, desde: Locator, y: number) {
  if (!(await desde.evaluate((el) => !!el.closest("[data-cajon]")))) return;
  const c = (await page.locator("[data-cajon]").boundingBox())!;
  await page.mouse.move(c.x + c.width + 40, y, { steps: 6 });
  await expect(page.locator("[data-cajon]")).not.toHaveAttribute("data-abierto", "");
}

/** El jefe toca a un paciente del cajón (elige turno) y abre su detalle desde la guía. */
export async function detalleDelPaciente(page: Page, fila: Locator) {
  await fila.click();
  await expect(page.getByText(/Toca un turno para/)).toBeVisible();
  await page.getByRole("button", { name: "Detalle", exact: true }).click();
}
