import { expect, test, type Page, type Request } from "@playwright/test";
import { demorarViajes, esAccion } from "./apoyo/red";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
} from "./apoyo/supabase";

/**
 * El buscador CIE con señal de teléfono (80 ms por viaje): al escribir seguido no hacen fila las
 * búsquedas viejas; la lista que queda es la del texto completo y llega pronto.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(90_000);
test.use({ viewport: { width: 1280, height: 900 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const META_MS = 600;
const esBusqueda = (url: string) => new URL(url).pathname.startsWith("/api/quirofano/cie");

async function abrir(page: Page) {
  const j = await sembrarJefatura();
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/quirofano/solicitar");
  await expect(page.locator("[data-formulario-externa]")).toBeVisible();
}

/** Teclea como una persona y mide de la última tecla al último cambio de lo que se ve. */
async function teclearYMedir(page: Page, catalogo: "cie10" | "cie9", texto: string) {
  const caja = page.locator(`[data-buscador-cie="${catalogo}"]`);
  const campo = caja.getByRole("combobox");
  await expect(campo).toBeVisible();
  await campo.click();
  await caja.evaluate((raiz) => {
    const w = window as unknown as { __tecla: number; __cambio: number };
    w.__tecla = w.__cambio = 0;
    raiz.addEventListener("input", () => (w.__tecla = performance.now()), true);
    new MutationObserver(() => (w.__cambio = performance.now())).observe(raiz, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  let peticiones = 0;
  // Con los eventos de la petición y no con `response().finished()`: si se cancela cuando ya
  // llegaron las cabeceras, ese no termina nunca, aunque el navegador ya la haya soltado.
  const enVuelo = new Set<Request>();
  const empieza = (r: Request) => {
    if (!esAccion(r) && !esBusqueda(r.url())) return;
    peticiones++;
    enVuelo.add(r);
  };
  const acaba = (r: Request) => void enVuelo.delete(r);
  page.on("request", empieza);
  page.on("requestfinished", acaba);
  page.on("requestfailed", acaba);
  await campo.pressSequentially(texto, { delay: 150 });
  // Hasta que se vacíe la fila (y un respiro, por si sale otra detrás).
  for (let quieto = 0; quieto < 8;) {
    await page.waitForTimeout(200);
    quieto = enVuelo.size ? 0 : quieto + 1;
  }
  page.off("request", empieza);
  page.off("requestfinished", acaba);
  page.off("requestfailed", acaba);
  const ms = await page.evaluate(() => {
    const w = window as unknown as { __tecla: number; __cambio: number };
    return Math.round(w.__cambio - w.__tecla);
  });
  const opciones = await caja.getByRole("option").allTextContents();
  return { ms, peticiones, opciones };
}

for (const [catalogo, texto] of [
  ["cie10", "fractura humero"],
  ["cie9", "reduccion abierta radio"],
] as const) {
  test(`${catalogo}: con 80 ms por viaje, la lista final llega en ${META_MS} ms o menos`, async ({
    page,
  }) => {
    await abrir(page);
    await demorarViajes(page, 80);
    const m = await teclearYMedir(page, catalogo, texto);
    console.log(`MEDIDA ${catalogo}: ${m.ms} ms, ${m.peticiones} peticiones`);
    expect(m.opciones.length).toBeGreaterThan(0);
    // Lo que queda es lo del texto completo, no lo de una búsqueda de en medio.
    const caja = page.locator(`[data-buscador-cie="${catalogo}"]`);
    await expect(caja.locator("[data-buscando], [data-atrasada]")).toHaveCount(0);
    await caja.getByRole("combobox").fill("");
    await caja.getByRole("combobox").fill(texto);
    await expect(caja.getByRole("option").first()).toBeVisible();
    expect(await caja.getByRole("option").allTextContents()).toEqual(m.opciones);
    expect(m.ms).toBeLessThanOrEqual(META_MS);
  });
}

test("mientras llega lo nuevo se ve lo ya encontrado, atenuado, y Enter no elige lo viejo", async ({
  page,
}) => {
  await abrir(page);
  const caja = page.locator('[data-buscador-cie="cie10"]');
  const campo = caja.getByRole("combobox");
  await campo.fill("fractura humero");
  await expect(caja.getByRole("option").first()).toBeVisible();
  const antes = await caja.getByRole("option").allTextContents();
  let soltar = () => {};
  const espera = new Promise<void>((r) => (soltar = r));
  await page.route("**/api/quirofano/cie**", async (ruta) => {
    await espera;
    await ruta.fallback().catch(() => {});
  });
  await campo.fill("coxartrosis");
  await expect(caja.locator("[data-buscando]")).toBeVisible();
  await expect(caja.locator("[data-atrasada]")).toBeVisible();
  expect(await caja.getByRole("option").allTextContents()).toEqual(antes);
  await campo.press("Enter");
  await expect(campo).toHaveValue("coxartrosis");
  soltar();
  await expect(caja.locator("[data-buscando], [data-atrasada]")).toHaveCount(0);
  await expect(caja.getByRole("option").first()).toContainText(/coxartrosis/i);
  await campo.press("Enter");
  await expect(caja.locator("[data-nombre-catalogo]")).toContainText(/coxartrosis/i);
});

test("la ruta del buscador no contesta sin sesión ni con un catálogo inventado", async ({
  page,
  request,
}) => {
  expect((await request.get("/api/quirofano/cie?catalogo=cie9&q=femur")).status()).toBe(401);
  expect((await request.get("/api/quirofano/cie?catalogo=cie10&q=femur")).status()).toBe(401);
  await abrir(page);
  expect((await page.request.get("/api/quirofano/cie?catalogo=x&q=femur")).status()).toBe(400);
  expect((await page.request.get("/api/quirofano/cie?catalogo=cie9&q=femur")).status()).toBe(200);
});
