import { expect, type Locator, type Page } from "@playwright/test";
import {
  darPin,
  idDe,
  PIN_DE_PRUEBA,
  psql,
  sembrarPersonas,
  type PersonaSembrada,
} from "./supabase";

/**
 * Personas del servicio que todavía no entran (las que el jefe dio de alta antes de que cada quien se
 * registrara con el enlace): sin PIN y sin código. Los demás del servicio se quedan con PIN, para que
 * solo falten ellas. Devuelve sus ids.
 */
export async function sembrarSinEntrar(
  servicioId: string,
  personas: (PersonaSembrada & { telefono?: string })[],
): Promise<Map<string, string>> {
  const unidad = psql(`select unidad_id from public.servicios where id = '${servicioId}'`);
  const antes = psql(`select coalesce(string_agg(p.id::text, ','), '') from public.personal p
                       where p.servicio_id = '${servicioId}' and p.tipo in ('medico_base', 'residente')
                         and not exists (select from privado.pines k where k.personal_id = p.id)`);
  for (const id of antes.split(",").filter(Boolean)) darPin(id, PIN_DE_PRUEBA);
  const ids = sembrarPersonas(unidad, servicioId, personas);
  for (const { nombre, telefono } of personas)
    if (telefono) ponerTelefono(await idDe(servicioId, nombre), telefono);
  return ids;
}

export function ponerTelefono(personaId: string, telefono: string) {
  psql(`insert into privado.telefonos_personal (personal_id, unidad_id, servicio_id, telefono, actualizado_por)
        select p.id, p.unidad_id, p.servicio_id, '${telefono}',
               (select j.id from public.personal j where j.servicio_id = p.servicio_id and j.tipo = 'jefe' limit 1)
          from public.personal p where p.id = '${personaId}'`);
}

/** «Entregar códigos a los N que faltan», con su confirmación. */
export async function entregarCodigos(page: Page) {
  await page.locator("[data-entregar-faltantes]").click();
  await page
    .getByRole("alertdialog", { name: /^¿Entregar (un código nuevo|códigos nuevos)\?$/ })
    .getByRole("button", { name: "Entregar", exact: true })
    .click();
}

/**
 * «Agregar personas» (la colegiada y los proveedores) con un renglón por persona (maqueta acceso-telegram.html, sección 1A): llena
 * nombre y teléfono de cada renglón (agregando renglones con «Agregar otra persona»). Teléfonos
 * ficticios (999 555 01xx); el proveedor de Telegram de las pruebas es el simulador.
 */
export interface PersonaDelFormulario {
  nombre: string;
  telefono?: string;
}

export async function llenarPersonas(hoja: Locator, personas: PersonaDelFormulario[]) {
  for (const [i, p] of personas.entries()) {
    if (i > 0) await hoja.getByRole("button", { name: "Agregar otra persona" }).click();
    const renglon = hoja.locator("[data-renglon-persona]").nth(i);
    await renglon.getByLabel("Nombre", { exact: true }).fill(p.nombre);
    if (p.telefono) await renglon.getByLabel(/^Teléfono de /).fill(p.telefono);
  }
}

/** Simula el menú de compartir del teléfono: guarda el texto compartido en window.__compartido. */
export async function simularMenuDeCompartir(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __compartido: string[] };
    w.__compartido = [];
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (datos: { text?: string }) => {
        w.__compartido.push(datos.text ?? "");
      },
    });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: () => true });
  });
}

export async function textosCompartidos(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __compartido: string[] }).__compartido);
}

/**
 * Toca «Compartir el código de …» cuando su mensaje ya está listo: la pantalla lo prepara justo
 * después de mostrar el resultado (el menú de compartir solo se abre dentro del toque) y, si se toca
 * antes, pide volver a tocar. Reintenta hasta que el menú simulado recibe el texto, sin compartir
 * dos veces.
 */
export async function compartirCodigoDe(page: Page, hoja: Locator, nombre: string) {
  const antes = (await textosCompartidos(page)).length;
  await expect(async () => {
    if ((await textosCompartidos(page)).length > antes) return;
    await hoja.getByRole("button", { name: `Compartir el código de ${nombre}` }).click();
    expect((await textosCompartidos(page)).length).toBeGreaterThan(antes);
  }).toPass({ timeout: 15_000 });
}

/** Espera la pantalla de resultado de «Agregar personas» o de «Entregar códigos». */
export async function esperarResultado(page: Page, titulo: RegExp | string) {
  const hoja = page.getByRole("dialog", { name: "Códigos", exact: true });
  await expect(hoja.getByRole("heading", { name: titulo })).toBeVisible();
  return hoja;
}
