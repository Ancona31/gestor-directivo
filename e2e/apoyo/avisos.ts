import { expect, type Page } from "@playwright/test";

/** El aviso de que algo cambió ya se vio: el siguiente toque cuenta (vigente.tsx). */
export const avisoVisto = (page: Page) =>
  expect(
    page.locator('[data-paso]:not([data-saliente]) [data-avisos="vistos"]').locator("visible=true"),
  ).toHaveCount(1, { timeout: 20_000 });

/** La tarjeta de choque de un embudo ya se vio: sus botones contestan. */
export const tarjetaVista = async (page: Page) => {
  await expect(page.getByText("Sin guardar", { exact: false }).last()).toBeVisible();
  await page.waitForTimeout(1_200);
};
