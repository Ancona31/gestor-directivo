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

// QX (decisión del jefe, 11 dic): médicos de base y residentes tienen su propio «Quirófano» en la
// barra lateral, como el jefe en su Inicio (una sección por bloque), pero solo con lo que tienen
// autorizado: el médico de base ve Mi servicio, Solicitar cirugía, Mis solicitudes y Vigencias; el
// residente, Mi servicio. Nadie que no sea jefe ve Configuración ni la colegiada, y por la URL lo
// que no les toca los regresa a «Mi servicio». En el teléfono no cambia nada (pestañas de Piso;
// «Más» → Quirófano). Contra el Supabase local, con datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function entrarComo(page: Page, j: Jefatura, nombre: string) {
  await quitarSesion(page);
  await page.goto(`/e/${await crearEnlacePersona(j.servicioId, nombre)}`);
  await expect(page).toHaveURL(/\/hoy$/);
}

async function entrarJefe(page: Page, j: Jefatura) {
  await quitarSesion(page);
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

const barra = (page: Page) => page.getByRole("navigation", { name: "Secciones" });

/** Rótulos de sección y destinos de la barra lateral, en orden. */
async function contenidoDeBarra(page: Page) {
  const b = barra(page);
  await expect(b).toBeVisible();
  return {
    secciones: (await b.locator("[data-modulo] > button").allInnerTexts()).map((t) =>
      t.trim().toLowerCase(),
    ),
    // La entrega de guardia depende de la hora (05:00 a la hora de corte): no cuenta aquí.
    destinos: (await b.getByRole("list").getByRole("link").allInnerTexts())
      .map((t) => t.trim())
      .filter((t) => t !== "Entrega de guardia"),
  };
}

/** Ningún renglón de la barra encima de otro. */
async function sinEncimados(page: Page) {
  await expect(barra(page).getByRole("listitem").first()).toBeVisible();
  const cajas = await barra(page)
    .getByRole("listitem")
    .evaluateAll((li) => li.map((x) => x.getBoundingClientRect().toJSON() as DOMRect));
  for (let i = 1; i < cajas.length; i++)
    expect(cajas[i].top).toBeGreaterThanOrEqual(cajas[i - 1].bottom - 0.5);
}

/** Lo que no le toca, abierto por su dirección, lo regresa a «Mi servicio». */
async function regresaAMiServicio(page: Page, ruta: string) {
  await page.goto(ruta);
  await expect(page).toHaveURL(/\/quirofano$/);
  await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
}

test.describe("escritorio 1280", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("médico de base: entra a Quirófano desde la barra, ve lo suyo y regresa a Piso", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarComo(page, j, j.medicos[0]);
    // Sin selector de bloques (eso es del jefe), pero con su sección «Quirófano» en la barra.
    await expect(page.getByRole("navigation", { name: "Bloque" })).toHaveCount(0);
    // Mientras carga la persona, la barra muestra un instante solo el bloque actual: se espera.
    await expect
      .poll(async () => (await contenidoDeBarra(page)).secciones)
      .toEqual(["piso", "quirófano", "administrativo"]);
    const enPiso = await contenidoDeBarra(page);
    expect(enPiso.destinos.slice(-5)).toEqual([
      "Mi servicio",
      "Solicitar cirugía",
      "Mis solicitudes",
      "Vigencias",
      "Calendario",
    ]);
    // Lo de la jefatura (concentrado de solicitudes, colegiada, configuración) no es suyo.
    for (const ajeno of ["Solicitudes", "Colegiada", "Ajustes de quirófano", "Configuración"])
      expect(enPiso.destinos).not.toContain(ajeno);
    // p3: la lista de pendientes es de todos.
    expect(enPiso.destinos).toContain("Pendientes");
    await sinEncimados(page);

    // Entra con un clic…
    await barra(page).getByRole("link", { name: "Mi servicio" }).click();
    await expect(page).toHaveURL(/\/quirofano$/);
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
    await expect(barra(page).getByRole("link", { name: "Mi servicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // …la barra es la misma (Piso sigue a la vista) y Solicitar y Mis solicitudes van dentro.
    await expect.poll(() => contenidoDeBarra(page)).toEqual(enPiso);
    await barra(page).getByRole("link", { name: "Solicitar cirugía" }).click();
    await expect(page).toHaveURL(/\/quirofano\/solicitar$/);
    await barra(page).getByRole("link", { name: "Mis solicitudes" }).click();
    await expect(page).toHaveURL(/\/quirofano\/mis-solicitudes$/);
    await expect(page.getByRole("heading", { level: 1, name: "Mis solicitudes" })).toBeVisible();
    // …y regresa a Piso con otro clic.
    await barra(page).getByRole("link", { name: "Resumen de piso" }).click();
    await expect(page).toHaveURL(/\/hoy$/);

    // Por la URL: Configuración y la colegiada no son suyas.
    await regresaAMiServicio(page, "/quirofano/configuracion");
    await regresaAMiServicio(page, "/quirofano/configuracion/festivos");
    await page.goto("/colegiada");
    await expect(page).not.toHaveURL(/\/colegiada/);
    // Las vigencias sí (en solo lectura).
    await page.goto("/quirofano/configuracion/vigencias");
    await expect(page).toHaveURL(/\/quirofano\/configuracion\/vigencias$/);
    await expect(page.getByRole("heading", { level: 1, name: "Vigencias" })).toBeVisible();
  });

  test("residente: en Quirófano solo «Mi servicio»; lo demás lo regresa", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarComo(page, j, j.residente);
    // Mientras carga la persona, la barra muestra un instante solo el bloque actual: se espera.
    await expect
      .poll(async () => (await contenidoDeBarra(page)).secciones)
      .toEqual(["piso", "quirófano", "administrativo"]);
    const enPiso = await contenidoDeBarra(page);
    expect(enPiso.destinos.slice(-2)).toEqual(["Mi servicio", "Calendario"]);
    for (const ajeno of [
      "Solicitudes",
      "Solicitar cirugía",
      "Mis solicitudes",
      "Vigencias",
      "Colegiada",
      "Ajustes de quirófano",
      "Configuración",
    ])
      expect(enPiso.destinos).not.toContain(ajeno);
    // Sus pendientes siguen en Piso.
    expect(enPiso.destinos).toContain("Pendientes");
    await sinEncimados(page);

    await barra(page).getByRole("link", { name: "Mi servicio" }).click();
    await expect(page).toHaveURL(/\/quirofano$/);
    await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
    await expect.poll(() => contenidoDeBarra(page)).toEqual(enPiso);
    // Ve, no programa: sin «Solicitar» ni «Mis solicitudes» en la pantalla.
    await expect(page.getByRole("link", { name: "Solicitar cirugía" })).toHaveCount(0);
    await barra(page).getByRole("link", { name: "Censo" }).click();
    await expect(page).toHaveURL(/\/censo$/);

    for (const ruta of [
      "/quirofano/solicitar",
      "/quirofano/mis-solicitudes",
      "/quirofano/configuracion",
      "/quirofano/configuracion/vigencias",
    ])
      await regresaAMiServicio(page, ruta);
    await page.goto("/colegiada");
    await expect(page).not.toHaveURL(/\/colegiada/);
  });

  test("jefe: todos sus módulos en la barra, en Piso y en Quirófano, con lo de la jefatura", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await page.goto("/hoy");
    // Decisión de Ángel (26 dic): el jefe ve siempre todos los módulos, no solo el de la pantalla.
    await expect
      .poll(async () => (await contenidoDeBarra(page)).secciones)
      .toEqual(["piso", "quirófano", "administrativo"]);
    const enPiso = await contenidoDeBarra(page);
    await page
      .getByRole("navigation", { name: "Bloque" })
      .getByRole("link", { name: "Quirófano" })
      .click();
    await expect(page).toHaveURL(/\/quirofano$/);
    // La misma barra. Además de lo del médico de base, el jefe tiene el concentrado de solicitudes,
    // la colegiada y la configuración.
    expect(await contenidoDeBarra(page)).toEqual(enPiso);
    expect(enPiso.destinos.slice(-8)).toEqual([
      "Mi servicio",
      "Solicitudes",
      "Solicitar cirugía",
      "Mis solicitudes",
      "Colegiada",
      "Ajustes de quirófano",
      "Calendario",
      "Atención a pacientes",
    ]);
  });
});

test.describe("teléfono 390", () => {
  const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
  test.use({
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    viewport: { width: 390, height: 844 },
  });

  test("médico de base y residente: «Más» → Quirófano, con su propia barra", async ({ page }) => {
    const j = await sembrarJefatura();
    for (const persona of [j.medicos[0], j.residente]) {
      await entrarComo(page, j, persona);
      // Sin barra lateral a la vista: solo las pestañas de Piso.
      const pestanas = page
        .getByRole("navigation", { name: "Secciones" })
        .filter({ visible: true });
      await expect(pestanas).toHaveCount(1);
      await expect(pestanas.getByRole("link")).toHaveText(["Resumen", "Censo", "Ingresar", "Más"]);
      await pestanas.getByRole("link", { name: "Más" }).click();
      await expect(page).toHaveURL(/\/mas$/);
      await page
        .locator("#contenido")
        .getByRole("link", { name: "Quirófano", exact: true })
        .click();
      await expect(page).toHaveURL(/\/quirofano$/);
      await expect(page.getByRole("heading", { level: 1, name: "Mi servicio" })).toBeVisible();
      expect(await colisiones(page)).toEqual([]);
      await expect(
        page
          .getByRole("navigation", { name: "Secciones" })
          .filter({ visible: true })
          .getByRole("link"),
      ).toHaveText(
        persona === j.residente
          ? ["Mi servicio", "Más"]
          : ["Mi servicio", "Solicitar", "Solicitudes", "Más"],
      );
      // El selector de bloques solo le da Piso y Quirófano, y por ahí regresa.
      await page.getByRole("button", { name: /Bloque: Quirófano/ }).click();
      await expect(page.getByRole("menuitem")).toHaveText(["Piso", "Quirófano", "Administrativo"]);
      await page.getByRole("menuitem", { name: "Piso" }).click();
      await expect(page).toHaveURL(/\/hoy$/);
    }
  });

  test("jefe: pestañas de Quirófano con el concentrado de solicitudes", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await page.goto("/quirofano");
    await expect(
      page
        .getByRole("navigation", { name: "Secciones" })
        .filter({ visible: true })
        .getByRole("link"),
    ).toHaveText(["Mi servicio", "Colegiada", "Solicitudes", "Más"]);
    // Cuatro pestañas caben a 390 px sin recortarse ni salirse, claro y oscuro.
    for (const esquema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: esquema });
      expect(await colisiones(page, 'nav[aria-label="Secciones"][data-fijo-abajo]')).toEqual([]);
    }
  });
});
