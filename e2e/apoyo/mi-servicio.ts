import { expect, type Locator, type Page } from "@playwright/test";
import { arrastrarRaton } from "./mi-servicio-bloques";
import { cajaVisible } from "./caja-visible";

/**
 * «Mi servicio» por bloques para las pruebas que solo pasan por él (publicar, cierre, código, cola
 * externa…): abrir la cola, su renglón, el chip de una cirugía y soltarla en un espacio.
 */
export type ColaDePrueba = "piso" | "externa" | "suspendidas";

/** Abre «Por programar» en esa pestaña (escritorio: tira y cajón; teléfono y plegable: hoja). */
export async function abrirPorProgramar(page: Page, cola: ColaDePrueba = "piso") {
  await expect(page.locator("[data-ms]").first()).toBeVisible({ timeout: 30_000 });
  const boton = page.locator("[data-boton-por-programar]").filter({ visible: true }).first();
  const tira = page.locator(`[data-ms-tira-cola='${cola}']`);
  if (await tira.isVisible()) {
    await tira.click();
    await expect(page.locator("[data-ms-cajon]")).toHaveAttribute("data-abierto");
  } else {
    if (await boton.isVisible()) await boton.click();
    await page.locator(`[data-ms-pestana='${cola}']`).filter({ visible: true }).click();
  }
  // Termina de entrar antes de medir sus renglones.
  await page.waitForTimeout(450);
}

/** El renglón de la cola: la estancia (Piso) o la cirugía (externa y suspendidas). */
export const filaDeCola = (page: Page, id: string) =>
  page.locator(`[data-ms-cola-item="${id}"]`).filter({ visible: true });

/** El chip de una cirugía viva en el calendario (en Día, con el nombre completo). */
export const chipDe = (page: Page, texto: string) =>
  page.locator("[data-ms-chip]:not(.mst-nr)", { hasText: texto });

/** La suspendida o cancelada, atenuada junto a su turno (en escritorio, con el nombre en su etiqueta). */
export const noRealizadaDe = (page: Page, nombre: string) =>
  page.locator(`:is([data-ms-no-realizada], .mst-nr)[aria-label*="${nombre}"]`);

/** Los espacios de un turno («sala|fecha|turno»). */
export const turnoDe = (page: Page, salaId: string, fecha: string, turno: string) =>
  page.locator(`[data-ms-turno="${salaId}|${fecha}|${turno}"]`);

/** Arrastra con el ratón a un espacio libre («sala|fecha|turno|espacio»). */
export async function soltarEn(page: Page, desde: Locator, clave: string) {
  const destino = page.locator(`[data-ms-soltar="espacio|${clave}"]`);
  const { soltar } = await arrastrarRaton(page, desde, () => destino);
  // El cajón de la cola termina de quitarse de encima (con el ratón quieto no se vuelve a mirar).
  await page.waitForTimeout(400);
  const b = await cajaVisible(destino);
  await page.mouse.move(b.x + b.width / 2 + 2, b.y + b.height / 2 + 1);
  await expect(destino).toHaveAttribute("data-ms-encima", "ok");
  await soltar();
}

/** La operación que falta (CIE-9 y su complemento), en la hoja que la pide. */
export async function elegirOperacion(
  hoja: Locator,
  o: { codigo?: string; complemento?: string } = {},
) {
  const codigo = o.codigo ?? "79.35";
  const bloque = hoja.locator("[data-codigo-operacion]");
  await expect(bloque).toBeVisible();
  await bloque.getByRole("combobox").fill(codigo);
  await bloque.locator(`[role="option"][data-codigo="${codigo}"]`).first().click();
  await bloque
    .getByRole("textbox", { name: /Complemento/ })
    .fill(o.complemento ?? "RAFI de prueba con placa");
}
