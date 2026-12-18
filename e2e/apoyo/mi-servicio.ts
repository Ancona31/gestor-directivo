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

/**
 * 1138: la hoja de programar de un paciente de Piso sin código pide la operación (CIE-9 y su
 * complemento) antes de dar fecha. Busca el código, lo elige y escribe el complemento.
 */
export async function elegirOperacionEnLaHoja(
  hoja: Locator,
  o: { buscar?: string; codigo?: string; complemento?: string } = {},
) {
  const codigo = o.codigo ?? "79.35";
  const bloque = hoja.locator("[data-codigo-operacion]");
  await expect(bloque).toBeVisible();
  await expect(hoja.getByRole("button", { name: "Programar", exact: true })).toBeDisabled();
  await bloque.getByRole("combobox").fill(o.buscar ?? codigo);
  await bloque.locator(`[role="option"][data-codigo="${codigo}"]`).first().click();
  await bloque
    .getByRole("textbox", { name: /Complemento/ })
    .fill(o.complemento ?? "RAFI de prueba con placa");
}
