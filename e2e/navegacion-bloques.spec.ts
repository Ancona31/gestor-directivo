import { devices, expect, test, type Page } from "@playwright/test";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { relojEnVentanaEntrega } from "./apoyo/entrega";

// Navegación por bloques (maqueta navegacion-bloques.html) contra el Supabase local, con datos
// ficticios: aterrizaje del jefe en el tablero, bloques y destinos, engrane de Configuración,
// médico sin selector ni Configuración, y teléfonos del jefe y del médico.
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

test.describe("escritorio", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("el jefe aterriza en el tablero del servicio, con estado vacío digno", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await expect(
      page.getByRole("heading", { level: 1, name: "Tablero del servicio" }),
    ).toBeVisible();
    const protagonista = page.getByRole("region", { name: "Ocupación y graves" });
    await expect(protagonista).toBeVisible();
    await expect(protagonista.getByText("Ningún paciente grave.")).toBeVisible();
    await expect(page.getByText("Aún no se ha entregado ninguna guardia")).toBeVisible();
    await expect(page.getByRole("region", { name: "Pendientes del piso" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Avisos de acceso" })).toBeVisible();
    // "Cirugías de hoy" queda oculta hasta que exista Quirófano.
    await expect(page.getByRole("region", { name: "Cirugías de hoy" })).toHaveCount(0);
    // Cada tarjeta lleva a su destino.
    await protagonista.getByRole("link", { name: "Ver en Hoy en el piso" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
  });

  test("bloques y destinos: Hoy, Censo e Ingresar a un clic desde Inicio y atajos", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    // La Entrega de guardia solo se ve de las 05:00 a la hora de corte (ronda del 2 dic, punto 3).
    await relojEnVentanaEntrega(page, j.servicioId);
    await entrarJefe(page, j);
    const lateral = page.getByRole("navigation", { name: "Secciones" });
    const bloques = page.getByRole("navigation", { name: "Bloque" });
    // Solo existe Piso: los bloques que aún no existen no se ven.
    await expect(bloques.getByRole("link")).toHaveText(["Piso"]);
    await expect(page.getByText("Quirófano")).toHaveCount(0);
    // Inicio lleva directo a los destinos del piso.
    for (const n of ["Hoy en el piso", "Censo", "Ingresar", "Entrega de guardia"]) {
      await expect(lateral.getByRole("link", { name: n, exact: true })).toBeVisible();
    }
    await lateral.getByRole("link", { name: "Censo", exact: true }).click();
    await expect(page).toHaveURL(/\/censo$/);
    await expect(bloques.getByRole("link", { name: "Piso" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await expect(lateral.getByRole("link", { name: "Censo", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // La barra lateral del bloque muestra solo sus destinos (Configuración va aparte, al fondo).
    await expect(lateral.getByRole("link", { name: "Médicos de base" })).toHaveCount(0);

    await page.getByRole("link", { name: "Inicio" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);
    await bloques.getByRole("link", { name: "Piso" }).click();
    await expect(page).toHaveURL(/\/hoy$/);

    // Atajos: Ctrl 2 → Censo, Ctrl 1 → Hoy, Ctrl , → Configuración. El escuchador vive en la
    // barra lateral desde antes del primer pintado y no se quita al navegar: un solo toque
    // basta en cuanto la ruta cambió (antes se perdía si llegaba antes del efecto).
    const atajo = async (tecla: string, ruta: RegExp) => {
      await page.keyboard.press(tecla);
      await expect(page).toHaveURL(ruta);
    };
    await atajo("Control+2", /\/censo$/);
    await atajo("Control+1", /\/hoy$/);
    await expect(page.locator("[data-engrane]:visible")).toHaveCount(1); // el marco del jefe ya cargó
    await atajo("Control+Comma", /\/jefatura\/configuracion$/);
  });

  test("engrane → Configuración → volver al bloque", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await page.goto("/censo");
    const lateral = page.getByRole("navigation", { name: "Secciones" });
    await lateral.getByRole("link", { name: /^Configuración/ }).click();
    await expect(page).toHaveURL(/\/jefatura\/configuracion$/);
    await expect(page.getByRole("heading", { level: 1, name: "Configuración" })).toBeVisible();
    for (const n of [
      "Médicos de base",
      "Residentes",
      "Guardias",
      "Rol",
      "Turnos",
      "Servicio",
      "Accesos",
      "Dispositivos",
    ]) {
      await expect(lateral.getByRole("link", { name: new RegExp(`^${n}`) })).toBeVisible();
    }
    await lateral.getByRole("link", { name: /^Médicos de base/ }).click();
    await expect(page).toHaveURL(/\/jefatura\/plantilla$/);
    await expect(lateral.getByRole("link", { name: /^Médicos de base/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // Hoy en el piso sigue a un clic con el selector de bloque.
    await expect(page.getByRole("navigation", { name: "Bloque" })).toBeVisible();
    await lateral.getByRole("link", { name: "Volver a Piso" }).click();
    await expect(page).toHaveURL(/\/censo$/);

    // Accesos: la pantalla nueva, con el camino a Dispositivos (lo que antes vivía ahí).
    await page.goto("/jefatura/accesos");
    await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
    await page.getByRole("link", { name: /Dispositivos con acceso/ }).click();
    await expect(page).toHaveURL(/\/jefatura\/dispositivos$/);
    await expect(page.getByRole("heading", { level: 1, name: "Dispositivos" })).toBeVisible();
  });

  test("médico: solo Piso, sin selector, sin Inicio ni Configuración", async ({ page }) => {
    const j = await sembrarJefatura();
    // La Entrega de guardia solo se ve de las 05:00 a la hora de corte (ronda del 2 dic, punto 3).
    await relojEnVentanaEntrega(page, j.servicioId);
    await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.medicos[0])}`);
    await expect(page).toHaveURL(/\/hoy$/);
    const lateral = page.getByRole("navigation", { name: "Secciones" });
    for (const n of ["Hoy en el piso", "Censo", "Ingresar", "Entrega de guardia"]) {
      await expect(lateral.getByRole("link", { name: n, exact: true })).toBeVisible();
    }
    await expect(page.getByRole("navigation", { name: "Bloque" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Inicio" })).toHaveCount(0);
    await expect(page.locator("[data-engrane]")).toHaveCount(0);
    // Las rutas de Configuración no le responden: van a la entrada del jefe.
    for (const ruta of ["/jefatura", "/jefatura/configuracion", "/jefatura/accesos"]) {
      await page.goto(ruta);
      await expect(page).toHaveURL(/\/entrar/);
      await expect(page.getByRole("heading", { name: "Configuración" })).toHaveCount(0);
    }
  });
});

test.describe("teléfono", () => {
  const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
  test.use({
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    viewport: { width: 390, height: 844 },
  });

  test("jefe: píldora de bloque con Inicio, Piso y Configuración; pestañas por bloque", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await expect(page.getByRole("heading", { level: 1, name: "Tablero" })).toBeVisible();
    // En Inicio no hay pestañas.
    await expect(page.getByRole("navigation", { name: "Secciones" })).toHaveCount(0);
    const pildora = page.getByRole("button", { name: /Bloque: Inicio/ });
    await pildora.click();
    const menu = page.getByRole("menu", { name: "Cambiar de bloque" });
    await expect(menu.getByRole("menuitem")).toHaveText(["Inicio", "Piso", "Configuración"]);
    await menu.getByRole("menuitem", { name: "Piso" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
    const pestanas = page.getByRole("navigation", { name: "Secciones" });
    await expect(pestanas.getByRole("link")).toHaveText(["Hoy", "Censo", "Ingresar", "Más"]);
    await page.getByRole("button", { name: /Bloque: Piso/ }).click();
    await page.getByRole("menuitem", { name: "Configuración" }).click();
    await expect(page).toHaveURL(/\/jefatura\/configuracion$/);
    await expect(page.getByRole("navigation", { name: "Secciones" })).toHaveCount(0);
  });

  test("médico: Hoy · Censo · Ingresar · Más, sin píldora de bloque", async ({ page }) => {
    const j = await sembrarJefatura();
    // La Entrega de guardia solo se ve de las 05:00 a la hora de corte (ronda del 2 dic, punto 3).
    await relojEnVentanaEntrega(page, j.servicioId);
    await page.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await expect(page.locator("[data-pildora-bloque]")).toHaveCount(0);
    const pestanas = page.getByRole("navigation", { name: "Secciones" });
    await expect(pestanas.getByRole("link")).toHaveText(["Hoy", "Censo", "Ingresar", "Más"]);
    await pestanas.getByRole("link", { name: "Más" }).click();
    await expect(page).toHaveURL(/\/mas$/);
    await expect(page.getByRole("link", { name: "Entrega de guardia" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Mi acceso/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Cerrar sesión/ })).toBeVisible();
    await expect(page.getByText("Configuración")).toHaveCount(0);
  });
});
