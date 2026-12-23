import { devices, expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { quitarSesion } from "./apoyo/sesion";

// Q0B (decisión del jefe, 11 dic): médicos de base y residentes no tienen selector de bloques; un
// renglón «Quirófano» en su «Más» los lleva a /quirofano. El jefe no lo tiene duplicado ahí: ya lo
// ve en su selector. Contra el Supabase local, con datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

/** Los renglones de «Más», en orden (sin el de cerrar sesión, que es un botón). */
function renglonesDeMas(page: Page) {
  return page.locator("#contenido").getByRole("listitem").getByRole("link");
}

/** Abre «Más», comprueba el renglón y lo toca hasta llegar a Quirófano · Mi servicio. */
async function deMasAQuirofano(page: Page, telefono: boolean) {
  // Su nombre accesible es «Quirófano» (el icono del bisturí es decorativo).
  const quirofano = page
    .locator("#contenido")
    .getByRole("link", { name: "Quirófano", exact: true });
  await expect(quirofano).toHaveCount(1);
  await expect(quirofano).toHaveAttribute("href", "/quirofano");
  // Va después de lo del piso (Pendientes, Modo pendientes, Entrega de guardia) y antes de lo personal.
  const titulos = (await renglonesDeMas(page).allInnerTexts()).map((t) => t.split("\n")[0]);
  // «Mi acceso» y «Tema» se reúnen en «Mi cuenta» (Configuración, entrega 2A).
  expect(titulos.indexOf("Quirófano")).toBeLessThan(titulos.indexOf("Mi cuenta"));
  expect(titulos).not.toContain("Tema");
  expect(titulos.indexOf("Quirófano")).toBeGreaterThan(titulos.indexOf("Pendientes"));
  if (titulos.includes("Modo pendientes"))
    expect(titulos.indexOf("Quirófano")).toBeGreaterThan(titulos.indexOf("Modo pendientes"));
  // Cero renglones encimados: cada uno empieza donde acaba el anterior.
  await expect(page.locator("#contenido").getByRole("listitem").first()).toBeVisible();
  const cajas = await page
    .locator("#contenido")
    .getByRole("listitem")
    .evaluateAll((li) => li.map((x) => x.getBoundingClientRect().toJSON() as DOMRect));
  for (let i = 1; i < cajas.length; i++)
    expect(cajas[i].top).toBeGreaterThanOrEqual(cajas[i - 1].bottom - 0.5);
  // Regla de colisiones del teléfono (sin textos encimados, recortados ni partidos).
  if (telefono) expect(await colisiones(page)).toEqual([]);
  await quirofano.click();
  await expect(page).toHaveURL(/\/quirofano$/);
  await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
}

for (const tamano of [
  { nombre: "escritorio 1280", viewport: { width: 1280, height: 800 }, telefono: false },
  { nombre: "teléfono 390", viewport: { width: 390, height: 844 }, telefono: true },
] as const) {
  test.describe(tamano.nombre, () => {
    const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
    test.use(
      tamano.telefono
        ? { userAgent, deviceScaleFactor, isMobile, hasTouch, viewport: tamano.viewport }
        : { viewport: tamano.viewport },
    );

    async function abrirMas(page: Page) {
      if (tamano.telefono) {
        await page
          .getByRole("navigation", { name: "Secciones" })
          .getByRole("link", { name: "Más" })
          .click();
      } else {
        // En escritorio la barra lateral no tiene «Más»: se abre por su dirección.
        await page.goto("/mas");
      }
      await expect(page).toHaveURL(/\/mas$/);
      await expect(page.getByRole("heading", { level: 1, name: "Más" })).toBeVisible();
    }

    test("médico de base y residente: «Más» → Quirófano", async ({ page }) => {
      const j = await sembrarJefatura();
      for (const persona of [j.medicos[0], j.residente]) {
        await quitarSesion(page);
        await page.goto(`/e/${await crearEnlacePersona(j.servicioId, persona)}`);
        await expect(page).toHaveURL(/\/hoy$/);
        // Sin selector de bloques: la única entrada es «Más».
        await expect(page.locator("[data-pildora-bloque]")).toHaveCount(0);
        await expect(page.getByRole("navigation", { name: "Bloque" })).toHaveCount(0);
        await abrirMas(page);
        await deMasAQuirofano(page, tamano.telefono);
        if (tamano.telefono) {
          // La barra es la de Quirófano, solo con lo suyo; por el bloque se regresa a Piso.
          await expect(
            page.getByRole("navigation", { name: "Secciones" }).getByRole("link"),
          ).toHaveText(
            persona === j.residente
              ? ["Mi servicio", "Más"]
              : ["Mi servicio", "Solicitar", "Solicitudes", "Más"],
          );
        }
      }
    });

    test("jefe: sin la entrada duplicada en «Más»; Quirófano sigue en su selector", async ({
      page,
    }) => {
      const j = await sembrarJefatura();
      await entrarJefe(page, j);
      await page.goto("/hoy");
      await abrirMas(page);
      // «Mi cuenta» reúne Mi acceso y Tema (entrega 2A).
      await expect(page.getByRole("link", { name: /Mi cuenta/ })).toBeVisible();
      await expect(renglonesDeMas(page).filter({ hasText: "Quirófano" })).toHaveCount(0);
      if (tamano.telefono) {
        await page.getByRole("button", { name: /Bloque: Piso/ }).click();
        await expect(
          page.getByRole("menu", { name: "Cambiar de bloque" }).getByRole("menuitem", {
            name: "Quirófano",
          }),
        ).toBeVisible();
      } else {
        await expect(
          page.getByRole("navigation", { name: "Bloque" }).getByRole("link", {
            name: "Quirófano",
          }),
        ).toBeVisible();
      }
    });
  });
}
