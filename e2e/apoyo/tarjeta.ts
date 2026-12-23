import { expect, type Locator, type Page } from "@playwright/test";
import { esperarHidratacion } from "./reposo";

/**
 * La tarjeta flotante del paciente (18 dic): reemplaza a la barra lateral en el censo, el pase y
 * el resumen. Es un <dialog> modal con el nombre del paciente como nombre accesible.
 */
export const tarjetaPaciente = (page: Page, nombre: string | RegExp) =>
  typeof nombre === "string"
    ? page.getByRole("dialog", { name: nombre, exact: true })
    : page.getByRole("dialog", { name: nombre });

/** Los bloques de la tarjeta (pendientes, protocolo, laboratorios, estudios, acciones…). */
export type BloqueTarjeta =
  | "pendientes"
  | "resultado"
  | "protocolo"
  | "material"
  | "laboratorios"
  | "estudios"
  | "acciones"
  | "valoraciones"
  | "datos"
  | "registro";

/** Un bloque de la tarjeta, abierto (si quedó plegado en este aparato, lo abre con un toque). */
export async function abrirBloque(f: Locator, bloque: BloqueTarjeta) {
  const s = f.locator(`[data-seccion-ficha="${bloque}"]`);
  await expect(s).toBeVisible({ timeout: 20_000 });
  if ((await s.getAttribute("data-abierta")) !== "si") {
    const titulo = s.locator("h3 button");
    await esperarHidratacion(titulo);
    await titulo.click();
  }
  await expect(s).toHaveAttribute("data-abierta", "si");
  return s;
}
