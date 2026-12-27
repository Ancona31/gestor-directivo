import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { equipoNuevo, escribirPin, sembrarHospital } from "./apoyo/entrada";
import {
  clienteDePruebas,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  nombrarSuplenteHoy,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Configuración › Personas y acceso en pestañas (entrega 2A; propuesta
// configuracion-organizacion.md y maqueta sección B) contra el Supabase local, con datos
// ficticios: las seis pestañas, la insignia de Solicitudes, autorizar con un toque, la ficha única
// de un médico y de un residente, el candado del suplente al nombrar suplente, el moderador sin
// jefatura que sigue en /colegiada, y nada encimado a 320, 360, 390 y 1280, en claro y oscuro.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const PESTANAS = [
  "Solicitudes",
  "Médicos de base",
  "Residentes",
  "Colegiada",
  "Proveedores",
  "Equipos",
];
const PIN = "604827";

async function entrar(page: Page, correo: string, contrasena: string) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña").fill(contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

const entrarJefe = (page: Page, j: Jefatura) => entrar(page, j.correo, j.contrasena);

/** Un médico de base del servicio con su propia cuenta (correo y contraseña de prueba). */
async function cuentaDe(j: Jefatura, nombre: string) {
  const correo = `cuenta-${randomBytes(4).toString("hex")}@ejemplo.test`;
  const contrasena = `Prueba-${randomBytes(6).toString("hex")}`;
  const { data, error } = await clienteDePruebas().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`cuenta: ${error?.message}`);
  const id = await idDe(j.servicioId, nombre);
  psql(`update public.personal set auth_user_id = '${data.user.id}' where id = '${id}'`);
  return { id, correo, contrasena };
}

const pestanas = (page: Page) => page.getByRole("navigation", { name: "Tipos de persona" });

/** La persona abre el enlace del servicio, llena el formulario y crea su PIN. */
async function pedirAcceso(page: Page, codigo: string, nombre: string) {
  await page.goto(`/r/${codigo}`);
  await expect(page).toHaveURL(/\/registro$/);
  await page.getByLabel("Nombre completo").fill(nombre);
  await page.getByRole("radio", { name: /^Residente/ }).click();
  await page.getByRole("button", { name: "R1", exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("PIN nuevo", { exact: true })).toBeVisible();
  await escribirPin(page, PIN);
  await expect(page.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
  await escribirPin(page, PIN);
  await expect(page.getByRole("heading", { name: "Tu solicitud está con Jefatura" })).toBeVisible();
}

test.describe("escritorio 1280", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("seis pestañas; la insignia de Solicitudes; el aviso del tablero lleva ahí y se autoriza con un toque", async ({
    page,
    browser,
  }) => {
    const j = await sembrarJefatura();
    sembrarHospital(j.servicioId);
    const sufijo = j.jefe.split(" ").at(-1)!;
    const nombre = `Mariana Prueba Pech ${sufijo}`;
    await entrarJefe(page, j);

    // Desde la barra: Personas y acceso abre Solicitudes, con sus seis pestañas.
    await page.goto("/configuracion");
    await page
      .getByRole("navigation", { name: "Secciones" })
      .getByRole("link", { name: /^Personas y acceso/ })
      .click();
    await expect(page).toHaveURL(/\/configuracion\/personas$/);
    for (const p of PESTANAS)
      await expect(pestanas(page).getByRole("link", { name: new RegExp(`^${p}`) })).toBeVisible();
    await expect(pestanas(page).getByRole("link", { name: /^Solicitudes/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.locator("[data-insignia-solicitudes]")).toHaveCount(0);
    await expect(page.getByText("Nadie espera autorización")).toBeVisible();

    // El enlace del servicio (la tarjeta de Acceso, montada aquí).
    const enlace = page.locator("[data-invitar] [data-enlace-invitacion]");
    await expect(enlace).toBeVisible();
    const codigo = (await enlace.innerText()).replace(/\s+/g, "").match(/r\/([a-z0-9-]+)$/)?.[1];
    if (!codigo) throw new Error("Enlace sin código");

    const telefono = await equipoNuevo(browser);
    await pedirAcceso(telefono.page, codigo, nombre);
    await telefono.contexto.close();

    // El aviso del tablero (1 toque) lleva a Solicitudes, con la insignia.
    await page.goto("/jefatura");
    const aviso = page.locator('[data-decision="solicitudes"]');
    await expect(aviso).toContainText(`${nombre} espera tu autorización`);
    await aviso.getByRole("link", { name: "Revisar" }).click();
    await expect(page).toHaveURL(/\/configuracion\/personas$/);
    await expect(page.locator("[data-insignia-solicitudes]")).toHaveText("1");
    // Autorizar: un toque en su guardia.
    const bandeja = page.locator("[data-bandeja-solicitudes]");
    await bandeja.getByRole("button", { name: `A: autorizar a ${nombre} en esta guardia` }).click();
    await expect(
      page.getByText(new RegExp(`^${nombre}: acceso autorizado; entra a la A .* a las 07:00$`)),
    ).toBeVisible();
    await expect
      .poll(
        () =>
          psql(
            `select coalesce(max(estado), '') from privado.solicitudes_acceso where nombre = '${nombre}'`,
          ),
        { timeout: 15_000 },
      )
      .toBe("autorizada");
    await page.reload();
    await expect(page.locator("[data-insignia-solicitudes]")).toHaveCount(0);

    // Ya está en Residentes.
    await pestanas(page)
      .getByRole("link", { name: /^Residentes/ })
      .click();
    await expect(page).toHaveURL(/\/configuracion\/personas\/residentes$/);
    await expect(page.locator("[data-persona]").filter({ hasText: nombre })).toBeVisible();

    // Las demás pestañas montan las piezas de siempre.
    await pestanas(page)
      .getByRole("link", { name: /^Proveedores/ })
      .click();
    await expect(page.getByText("Aún no hay proveedores con acceso.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Agregar proveedores" })).toBeVisible();
    await expect(page.getByText("Contratos y precios")).toHaveCount(0);
    await pestanas(page)
      .getByRole("link", { name: /^Equipos/ })
      .click();
    await expect(page.getByRole("region", { name: "Computadora del piso" })).toBeVisible();
    // Dispositivos de antes lleva aquí.
    await page.goto("/jefatura/dispositivos");
    await expect(page).toHaveURL(/\/configuracion\/personas\/equipos$/);
    await pestanas(page)
      .getByRole("link", { name: /^Colegiada/ })
      .click();
    await expect(page).toHaveURL(/\/configuracion\/personas\/colegiada$/);
    // Sin colegiada en el hospital, el jefe titular la estrena aquí mismo.
    await expect(page.getByRole("button", { name: "Estrenar la colegiada" })).toBeVisible();
    expect(await colisiones(page, "#contenido")).toEqual([]);
  });

  test("ficha única de un médico: lista angosta y ficha ancha; el titular nombra suplente", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    await page.goto("/configuracion/personas/medicos");
    await expect(page.locator("[data-contador-pin]")).toContainText("de 3");
    // Nadie se agrega a mano: cada quien se registra con el enlace, a la vista en la pestaña.
    await expect(page.getByRole("button", { name: /^Agregar/ })).toHaveCount(0);
    await expect(page.getByText("¿Falta un médico de base?", { exact: false })).toBeVisible();
    const medico = j.medicos[1];
    await page.locator("[data-persona]").filter({ hasText: medico }).click();
    // En escritorio se elige en el lugar: la URL lo recuerda y la ficha está al lado de la lista.
    await expect(page).toHaveURL(/\/configuracion\/personas\/medicos\?persona=/);
    const ficha = page.locator("[data-panel-ficha] [data-ficha-persona]");
    await expect(ficha.getByRole("heading", { name: medico })).toBeVisible();
    for (const s of ["datos", "acceso", "equipos", "papeles", "ausencias", "baja"])
      await expect(ficha.locator(`[data-seccion="${s}"]`)).toBeVisible();
    await expect(ficha.getByText("Turno laboral")).toBeVisible();
    await ficha.locator('[data-seccion="papeles"] summary').click();
    await expect(ficha.getByRole("button", { name: "Nombrar suplente…" })).toBeVisible();
    await expect(ficha.locator("[data-candado-titular]")).toHaveCount(0);
    expect(await colisiones(page, "#contenido")).toEqual([]);
  });

  test("el suplente ve el candado al nombrar suplente", async ({ browser }) => {
    const j = await sembrarJefatura();
    const s = await cuentaDe(j, j.medicos[2]);
    nombrarSuplenteHoy(s.id);
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
    const page = await ctx.newPage();
    await entrar(page, s.correo, s.contrasena);
    await page.goto(
      `/configuracion/personas/medicos?persona=${await idDe(j.servicioId, j.medicos[0])}`,
    );
    const ficha = page.locator("[data-panel-ficha] [data-ficha-persona]");
    await expect(ficha.getByRole("heading", { name: j.medicos[0] })).toBeVisible();
    await ficha.locator('[data-seccion="papeles"] summary').click();
    await expect(ficha.locator('[data-seccion="papeles"] [data-candado-titular]')).toBeVisible();
    await expect(ficha.getByRole("button", { name: "Nombrar suplente…" })).toHaveCount(0);
    // Autoriza solicitudes como el titular: la bandeja y la tarjeta están en su Solicitudes.
    await page.goto("/configuracion/personas");
    await expect(page.getByText("Nadie espera autorización")).toBeVisible();
    await ctx.close();
  });

  test("el moderador sin jefatura sigue en /colegiada y /colegiada/personas", async ({
    browser,
  }) => {
    const j = await sembrarJefatura();
    sembrarHospital(j.servicioId);
    psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
          select unidad_id, id from public.servicios where id = '${j.servicioId}'`);
    const m = await cuentaDe(j, j.medicos[0]);
    psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
          select unidad_id, id, '${m.id}', id from public.servicios where id = '${j.servicioId}'`);
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
    const page = await ctx.newPage();
    await page.goto("/entrar");
    await page.getByLabel("Correo").fill(m.correo);
    await page.getByLabel("Contraseña").fill(m.contrasena);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(/\/colegiada$/);
    await expect(page.getByRole("heading", { name: "Colegiada", exact: true })).toBeVisible();
    // Su pantalla de siempre; Configuración no le abre (lo de la colegiada sigue en /colegiada).
    await page.goto("/colegiada/personas");
    await expect(page).toHaveURL(/\/colegiada\/personas$/);
    await expect(page.getByRole("heading", { name: "Personas de la colegiada" })).toBeVisible();
    await page.goto("/colegiada/actas");
    await expect(page).toHaveURL(/\/colegiada\/actas$/);
    await page.goto("/configuracion/personas/colegiada");
    await expect(page).toHaveURL(/\/colegiada$/);
    await ctx.close();
  });
});

const TELEFONOS = [320, 360, 390] as const;

test.describe("teléfono", () => {
  const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone SE"];
  test.use({
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    viewport: { width: 390, height: 844 },
  });

  test("pestañas en dos renglones y ficha del residente con «‹ Residentes»; nada encimado a 320, 360 y 390, claro y oscuro", async ({
    page,
  }) => {
    const j = await sembrarJefatura();
    await page.setViewportSize({ width: 390, height: 844 });
    await entrarJefe(page, j);
    await page.goto("/configuracion/personas/residentes");
    await expect(page.locator("[data-persona]").filter({ hasText: j.residente })).toBeVisible();
    await page.locator("[data-persona]").filter({ hasText: j.residente }).click();
    await expect(page).toHaveURL(/\/configuracion\/personas\/residentes\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: j.residente })).toBeVisible();
    await expect(page.getByRole("link", { name: "Residentes", exact: true })).toBeVisible();
    // (Next conserva oculta la pantalla anterior: se mira solo lo visible.)
    await expect(page.locator('[data-seccion="acceso"]:visible')).toBeVisible();
    await expect(
      page
        .getByRole("button", { name: `Guardia de ${j.residente}: A. Cambiar` })
        .locator("visible=true"),
    ).toBeVisible();
    const ficha = page.url();

    for (const tema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: tema });
      for (const ancho of TELEFONOS) {
        await page.setViewportSize({ width: ancho, height: 740 });
        for (const ruta of [
          "/configuracion/personas",
          "/configuracion/personas/medicos",
          "/configuracion/personas/equipos",
          ficha,
        ]) {
          await page.goto(ruta);
          await expect(page.locator("h1:visible").first()).toBeVisible();
          await page.waitForTimeout(250);
          // La página nunca se desplaza de lado; la tira de pestañas sí, por dentro.
          const ancho2 = await page.evaluate(() => document.documentElement.scrollWidth);
          expect(ancho2, `${ruta} a ${ancho}`).toBeLessThanOrEqual(ancho);
          expect(await colisiones(page, "#contenido"), `${ruta} a ${ancho} ${tema}`).toEqual([]);
        }
      }
    }
    // A 320 las seis pestañas caben enteras en dos renglones: nada que deslizar ni a medias.
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto("/configuracion/personas/equipos");
    const tira = page.locator("[data-pestanas-personas]");
    await expect.poll(() => tira.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    for (const clave of [
      "solicitudes",
      "medicos",
      "residentes",
      "colegiada",
      "proveedores",
      "equipos",
    ])
      await expect(tira.locator(`[data-pestana='${clave}']`)).toBeInViewport({ ratio: 1 });
  });
});

test.describe("escritorio 1280, claro y oscuro", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("nada encimado en las pestañas ni en la ficha", async ({ page }) => {
    const j = await sembrarJefatura();
    await entrarJefe(page, j);
    for (const tema of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: tema });
      for (const ruta of [
        "/configuracion/personas",
        "/configuracion/personas/medicos",
        "/configuracion/personas/residentes",
        "/configuracion/personas/colegiada",
        "/configuracion/personas/proveedores",
        "/configuracion/personas/equipos",
      ]) {
        await page.goto(ruta);
        await expect(page.locator("h1:visible").first()).toBeVisible();
        await page.waitForTimeout(250);
        expect(await colisiones(page, "#contenido"), `${ruta} ${tema}`).toEqual([]);
      }
    }
  });
});

// Capturas de la entrega (docs/capturas/cfg2-personas/): 390 y 1440, claro y oscuro, de la pestaña
// Solicitudes (con una persona esperando) y de la ficha de un médico. Solo con CAPTURAS_CFG2=1.
test.describe("capturas", () => {
  test.skip(!process.env.CAPTURAS_CFG2, "Solo con CAPTURAS_CFG2=1");
  const RAIZ = resolve("docs/capturas/cfg2-personas");

  async function contexto(navegador: Browser, ancho: number, tema: "light" | "dark") {
    const telefono = ancho < 600;
    return navegador.newContext({
      ...(telefono ? devices["iPhone 15"] : {}),
      baseURL: `http://127.0.0.1:${process.env.E2E_PUERTO ?? 3100}`,
      viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      deviceScaleFactor: telefono ? 2 : 1,
      colorScheme: tema,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
  }

  test("390 y 1440, claro y oscuro", async ({ browser }) => {
    test.setTimeout(300_000);
    mkdirSync(RAIZ, { recursive: true });
    const j = await sembrarJefatura();
    sembrarHospital(j.servicioId);
    // Una persona esperando, por el flujo real (enlace → formulario → PIN).
    const jefe = await contexto(browser, 1440, "light");
    const p = await jefe.newPage();
    await entrarJefe(p, j);
    await p.goto("/configuracion/personas");
    const texto = await p.locator("[data-invitar] [data-enlace-invitacion]").innerText();
    const codigo = texto.replace(/\s+/g, "").match(/r\/([a-z0-9-]+)$/)?.[1];
    if (!codigo) throw new Error("Enlace sin código");
    await jefe.close();
    const tel = await equipoNuevo(browser);
    await pedirAcceso(tel.page, codigo, `Mariana Prueba Pech ${j.jefe.split(" ").at(-1)}`);
    await tel.contexto.close();
    const medico = await idDe(j.servicioId, j.medicos[0]);

    for (const ancho of [390, 1440])
      for (const tema of ["light", "dark"] as const) {
        const ctx = await contexto(browser, ancho, tema);
        const page = await ctx.newPage();
        await entrarJefe(page, j);
        for (const [nombre, ruta] of [
          ["solicitudes", "/configuracion/personas"],
          [
            "ficha-medico",
            ancho < 600
              ? `/configuracion/personas/medicos/${medico}`
              : `/configuracion/personas/medicos?persona=${medico}`,
          ],
        ] as const) {
          await page.goto(ruta);
          await expect(page.locator("h1:visible").first()).toBeVisible();
          await page.waitForLoadState("networkidle");
          if (nombre === "ficha-medico")
            await page.locator('[data-seccion="datos"] summary:visible').first().click();
          await page.waitForTimeout(600);
          await page.screenshot({
            path: `${RAIZ}/${ancho}-${tema === "light" ? "claro" : "oscuro"}-${nombre}.png`,
          });
        }
        await ctx.close();
      }
  });
});
