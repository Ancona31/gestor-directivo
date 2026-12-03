import { expect, type Page } from "@playwright/test";
import { esperarHidratacion } from "./reposo";

/**
 * Secciones plegadas del Resumen de piso (S1): de fábrica solo «El piso ahora» viene abierta. Las
 * pruebas que buscan algo DENTRO de otra sección la abren primero, como lo haría la persona (un
 * toque al título). Si ya está abierta, no la toca.
 */
export type SeccionResumen =
  | "piso"
  | "atencion"
  | "listos"
  | "les-falta"
  | "manana"
  | "programados"
  | "salidas"
  | "pendientes"
  | "guardia";

export const tituloDeSeccion = (page: Page, clave: SeccionResumen) =>
  page.locator(`[data-seccion="${clave}"] > h2 > button`);

export async function abrirSeccion(page: Page, ...claves: SeccionResumen[]) {
  for (const clave of claves) {
    const boton = tituloDeSeccion(page, clave);
    await esperarHidratacion(boton);
    if ((await boton.getAttribute("aria-expanded")) !== "true") await boton.click();
    await expect(boton).toHaveAttribute("aria-expanded", "true");
  }
}
