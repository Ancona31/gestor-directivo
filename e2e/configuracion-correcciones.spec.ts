import { devices, expect, test, type Page } from "@playwright/test";
import {
  crearEnlacePersona,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Ronda de correcciones del 2 de diciembre (docs/decisiones/2026-12-02-ronda-de-correcciones-piso.md),
// puntos 31–34 y 36, contra el Supabase local con datos ficticios. No depende de la hora del día.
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

/** Ningún <dialog> modal abierto: si queda uno (aunque oculto), toda la página está inerte. */
async function sinDialogoAbierto(page: Page) {
  await expect
    .poll(() => page.evaluate(() => [...document.querySelectorAll("dialog")].some((d) => d.open)))
    .toBe(false);
}

/** Recorre el embudo de la ausencia: tipo, desde (hoy), hasta y guardar. */
async function registrarAusencia(page: Page, nombre: string) {
  const embudo = page.getByRole("form", { name: `Ausencia de ${nombre}` });
  await expect(embudo).toBeVisible();
  // El clic de verdad: si la página quedara inerte (punto 32), aquí no pasaría nada.
  await embudo.getByText("Vacaciones", { exact: true }).click();
  await expect(embudo.getByRole("heading", { name: "¿Desde qué día?" })).toBeVisible();
  await page.getByRole("button", { name: /Siguiente/ }).click();
  await expect(embudo.getByRole("heading", { name: "¿Hasta qué día?" })).toBeVisible();
  const desde = await embudo.locator("input[type=date]").getAttribute("min");
  await embudo.locator("input[type=date]").fill(desde!);
  await page.getByRole("button", { name: /Revisar/ }).click();
  await page.getByRole("button", { name: /Guardar ausencia/ }).click();
  await expect(page.getByRole("heading", { name: "Ausencia guardada" })).toBeVisible();
}

test.describe("teléfono", () => {
  const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 15"];
  test.use({
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    viewport: { width: 390, height: 844 },
  });

  test("32: «Registrar ausencia…» desde «Guardias y rotación» no traba la app (la tarjeta se cierra al navegar)", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await page.goto("/configuracion/personas/residentes/guardias");
    await page.getByText("Registrar ausencia…").click();
    const pregunta = page.getByRole("dialog", { name: "¿Quién se ausenta?" });
    await pregunta.getByText(j.residente, { exact: true }).click();
    await expect(page).toHaveURL(/\/jefatura\/plantilla\/[0-9a-f-]+\/ausencia\?volver=guardias$/);
    await sinDialogoAbierto(page);
    await registrarAusencia(page, j.residente);
    await page.getByRole("link", { name: "Volver a Guardias y rotación" }).click();
    await expect(page).toHaveURL(/\/configuracion\/personas\/residentes\/guardias$/);
    await sinDialogoAbierto(page);
    // La página sigue respondiendo: un toque abre otra vez la tarjeta.
    await page.getByText("Registrar ausencia…").click();
    await expect(page.getByRole("dialog", { name: "¿Quién se ausenta?" })).toBeVisible();
  });

  test("32: la ausencia desde la ficha de un residente y de un médico de base", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    for (const [ruta, nombre, volver] of [
      ["/jefatura/residentes", j.residente, "Volver a Residentes"],
      ["/jefatura/plantilla", j.medicos[0], "Volver a Médicos de base"],
    ] as const) {
      await page.goto(`${ruta}?persona=${await idDe(j.servicioId, nombre)}`);
      await page.getByRole("link", { name: "Registrar ausencia…" }).locator("visible=true").click();
      await registrarAusencia(page, nombre);
      await page.getByRole("link", { name: volver }).click();
      await expect(page).toHaveURL(new RegExp(`${ruta}\\?persona=`));
      await sinDialogoAbierto(page);
      await expect(page.getByText("Vacaciones").locator("visible=true").first()).toBeVisible();
    }
  });

  test("34: las pantallas interiores tienen su «‹ volver», también por enlace directo", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    // Configuración en siete partes: las pantallas de antes vuelven a su parte; cada parte, a
    // Configuración.
    for (const [ruta, padre, destino] of [
      ["/jefatura/accesos", "Personas y acceso", /\/configuracion\/personas$/],
      ["/jefatura/residentes", "Personas y acceso", /\/configuracion\/personas$/],
      ["/configuracion/piso/guardias", "Piso", /\/configuracion\/piso$/],
      ["/configuracion/piso", "Configuración", /\/configuracion$/],
    ] as const) {
      await page.goto(ruta);
      const volver = page.getByRole("link", { name: padre, exact: true });
      await expect(volver).toBeVisible();
      // Área táctil de al menos 44 px (el botón mide 36 y su ::after lo agranda 4 px por lado).
      // Se mide con espera: la pantalla de carga (Suspense) ya trae el mismo «‹ volver» y
      // React 19 revela el contenido un momento después de `load` (agrupa las revelaciones); si se
      // mide el enlace de la carga justo cuando se reemplaza, `boundingBox()` da null.
      await expect
        .poll(async () => ((await volver.boundingBox())?.height ?? 0) + 8)
        .toBeGreaterThanOrEqual(44);
      await volver.click();
      await expect(page).toHaveURL(destino);
      await expect(page.getByRole("heading", { level: 1, name: padre })).toBeVisible();
    }
    // Las raíces no llevan volver: Configuración y el tablero tienen la píldora de bloque.
    await expect(page.getByRole("button", { name: /Bloque: Configuración/ })).toBeVisible();
  });

  test("33: el aviso de alta de un paciente va en el tablero, no en Accesos", async ({ page }) => {
    const j = await sembrarJefatura();
    const clave = `egreso_alta:e2e:${Math.random().toString(16).slice(2)}`;
    psql(`select app.fn_notificar('${j.servicioId}', 'egreso_alta', 'info',
            'Alta del paciente de la cama 12', '${clave}', 'Egresó por alta (prueba).',
            null, 'estancia', null)`);
    await entrarJefe(page, j);
    // En «Pide tu decisión» (tablero del servicio): el renglón resume y «Enterado» abre la lista.
    const fila = page.locator("[data-decision='altas']:visible");
    await expect(fila).toContainText("1 alta reciente");
    await expect(fila).toContainText("por enterar");
    await fila.getByRole("button", { name: /Enterado/ }).click();
    const altas = page.getByRole("region", { name: "1 alta reciente" });
    await expect(altas.getByText("Alta del paciente de la cama 12")).toBeVisible();

    await page.goto("/jefatura/accesos");
    await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
    await expect(page.getByText("Alta del paciente de la cama 12")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Otros avisos" })).toHaveCount(0);

    // «Listo» desde el tablero lo marca leído.
    await page.goto("/jefatura");
    await page
      .locator("[data-decision='altas']:visible")
      .getByRole("button", { name: /Enterado/ })
      .click();
    await altas.getByRole("button", { name: /Marcar leído: Alta del paciente/ }).click();
    await expect
      .poll(() =>
        psql(`select count(*) from public.notificaciones where servicio_id = '${j.servicioId}'
                and tipo = 'egreso_alta' and leida_en is null`),
      )
      .toBe("0");
  });
});

test.describe("escritorio", () => {
  // Bajo, para que la página tenga desplazamiento con unas cuantas tablas.
  test.use({ viewport: { width: 1440, height: 520 } });

  test("31: las tablas de residentes por guardia no tienen scroll vertical propio", async ({
    page,
  }) => {
    const sufijo = Math.random().toString(16).slice(2, 8);
    const j = await sembrarJefatura({
      otrosResidentes: ["B", "C", "D"].flatMap((g) =>
        ["R1", "R2", "R3"].map((grado) => ({
          nombre: `Residente ${g}${grado} ${sufijo}`,
          grado,
          guardia: g,
        })),
      ),
    });
    await entrarJefe(page, j);
    await page.goto("/jefatura/residentes");
    const tabla = page.locator("section[aria-label='Guardia B'] [role=region]");
    await expect(tabla).toBeVisible();
    expect(await tabla.evaluate((e) => getComputedStyle(e).overflowY)).toBe("hidden");
    // La rueda sobre la tabla mueve la página, no se queda atrapada en la tabla.
    const caja = await tabla.boundingBox();
    await page.mouse.move(caja!.x + 120, caja!.y + caja!.height / 2);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    expect(await tabla.evaluate((e) => e.scrollTop)).toBe(0);

    // 34 en escritorio: las pantallas de una parte no repiten el volver (está la barra lateral).
    await page.goto("/jefatura/accesos");
    await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
    await expect(
      page.locator("#contenido").getByRole("link", { name: "Personas y acceso", exact: true }),
    ).toBeHidden();
  });
});

test.describe("36: la portada", () => {
  test("sin sesión manda a entrar; el jefe va a su tablero; el personal a Hoy en el piso", async ({
    browser,
  }) => {
    const anonimo = await browser.newContext({
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const p1 = await anonimo.newPage();
    await p1.goto("/");
    await expect(p1).toHaveURL(/\/entrar$/);
    await expect(p1.getByRole("button", { name: "Entrar" })).toBeVisible();
    await anonimo.close();

    const j = await sembrarJefatura();
    const ctxJefe = await browser.newContext({
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const p2 = await ctxJefe.newPage();
    await entrarJefe(p2, j);
    await p2.goto("/");
    await expect(p2).toHaveURL(/\/jefatura$/);
    await ctxJefe.close();

    const ctxResidente = await browser.newContext({
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const p3 = await ctxResidente.newPage();
    await p3.goto(`/e/${await crearEnlacePersona(j.servicioId, j.residente)}`);
    await expect(p3).toHaveURL(/\/(hoy|proteger)$/);
    await p3.goto("/");
    await expect(p3).toHaveURL(/\/(hoy|proteger)$/);
    await ctxResidente.close();
  });
});
