import type { Page } from "@playwright/test";

/**
 * Quita la sesión para entrar como otra persona en la misma pestaña. Primero sale de la pantalla: si
 * aún relee algo (el refresco tras un cambio), ya sin sesión recibe la redirección a `/sin-acceso`, la
 * pantalla navega sola y aborta el `goto` que sigue (`net::ERR_ABORTED`).
 */
export async function quitarSesion(page: Page) {
  await page.goto("about:blank");
  await page.context().clearCookies();
}
