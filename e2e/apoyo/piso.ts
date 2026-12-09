import { expect, type Page } from "@playwright/test";

/**
 * Computadora del piso (0802): ya no hay lista completa. Se escribe el nombre (o lo que se pase en
 * `busqueda`, desde 3 letras) y se toca la coincidencia con ese nombre.
 */
export async function elegirEnElPiso(page: Page, nombre: string, busqueda = nombre) {
  await page.getByLabel("Escribe tu nombre").fill(busqueda);
  await page.getByRole("button", { name: new RegExp(`^${escapar(nombre)}`) }).click();
  await expect(page.getByRole("heading", { name: nombre })).toBeVisible();
}

/** El PIN de 6 se envía solo al sexto número: basta escribirlo. */
export async function ponerPin(page: Page, pin: string) {
  await page.getByLabel("Tu PIN").fill(pin);
}

function escapar(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
