import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { pisoTrasPrimerArranque } from "./apoyo/primer-arranque-piso";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

// Primer arranque (0091, docs/operacion/primer-arranque.md). Dos modos:
//  - Corrida normal (el servidor SIN INSTALACION_CODIGO): /instalar no existe (404).
//  - `npm run e2e:primer-arranque` (base local VACÍA y el servidor CON el código): código malo y
//    freno, instalación correcta con segundo factor, y luego 404 para siempre.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1440, height: 900 } });

const CODIGO = process.env.INSTALACION_CODIGO ?? "";
const RECUPERACION = process.env.RECUPERACION_CODIGO ?? "";
// WebAuthn no acepta una IP como rpID: la passkey se registra en http://localhost.
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;

test("/api/salud: la app habla con Supabase", async ({ request }) => {
  const respuesta = await request.get("/api/salud");
  expect(respuesta.status()).toBe(200);
  expect(await respuesta.json()).toMatchObject({ estado: "ok", supabase: "ok" });
});

test.describe("sin INSTALACION_CODIGO", () => {
  test.skip(CODIGO !== "", "el servidor de esta corrida tiene el código puesto");

  test("/instalar no existe", async ({ request }) => {
    const respuesta = await request.get("/instalar");
    expect(respuesta.status()).toBe(404);
  });

  test("/recuperar-jefe no existe", async ({ request }) => {
    expect((await request.get("/recuperar-jefe")).status()).toBe(404);
  });
});

async function llenar(page: Page, codigo: string, correo: string) {
  await page.getByLabel("Código de instalación").fill(codigo);
  await page.getByLabel("Hospital").fill("Hospital General de Prueba");
  await page.getByLabel("Servicio").fill("Traumatología y Ortopedia");
  await page.getByLabel("Tu nombre").fill("Dr. Dueño Prueba");
  await page.getByLabel("Correo").fill(correo);
  await page.getByLabel("Contraseña", { exact: true }).fill("Contraseña-de-prueba-1");
  await page.getByLabel("Escríbela otra vez").fill("Contraseña-de-prueba-1");
  await page.getByRole("button", { name: "Instalar" }).click();
}

test.describe("con INSTALACION_CODIGO en una base vacía", () => {
  test.skip(CODIGO === "", "solo con `npm run e2e:primer-arranque`");
  test.describe.configure({ mode: "serial" });
  // La sesión del jefe recién instalado (con su passkey virtual) sigue abierta para la prueba
  // del piso: así se arma la plantilla y los enlaces desde Jefatura, como lo hará el dueño.
  let jefe: BrowserContext | null = null;
  test.afterAll(async () => {
    await jefe?.close();
  });

  test("código malo: rechazo genérico y freno por IP", async ({ browser }) => {
    expect(psql("select count(*) from public.personal where auth_user_id is not null")).toBe("0");
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
    const page = await ctx.newPage();
    // Sin jefe titular todavía, tampoco hay nada que recuperar.
    expect((await page.request.get("/recuperar-jefe")).status()).toBe(404);
    await page.goto("/instalar");
    for (let i = 0; i < 5; i++) {
      await llenar(page, `${CODIGO}-equivocado`, "duenio@ejemplo.test");
      await expect(
        page.getByText("No se pudo instalar. Revisa el código y los datos"),
      ).toBeVisible();
    }
    // Con el freno puesto, ni el código correcto pasa desde esa IP.
    await llenar(page, CODIGO, "duenio@ejemplo.test");
    await expect(page.getByText("Demasiados intentos")).toBeVisible();
    expect(psql("select count(*) from public.personal where auth_user_id is not null")).toBe("0");
    expect(
      psql("select count(*) from public.unidades where nombre = 'Hospital General de Prueba'"),
    ).toBe("0");
    await ctx.close();
  });

  test("código correcto: crea hospital, servicio y jefe, y entra con su huella o cara", async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      baseURL: LOCAL,
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    await page.goto(`${LOCAL}/instalar`);
    await llenar(page, CODIGO, "duenio@ejemplo.test");
    await expect(page).toHaveURL(/\/entrar\/segundo-factor/);
    await page.getByRole("button", { name: "Registrar huella o cara" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);
    await expect(page.getByText("Dr. Dueño Prueba").first()).toBeVisible();
    // Cae en el tablero del servicio, con su estado vacío (servicio recién instalado).
    await expect(
      page.getByRole("heading", { level: 1, name: "Tablero del servicio" }),
    ).toBeVisible();
    await expect(page.getByText("Ningún paciente grave.")).toBeVisible();
    await expect(page.getByText("Aún no se ha entregado ninguna guardia")).toBeVisible();

    const fila = JSON.parse(
      psql(`select json_build_object('zona', u.zona_horaria, 'clave', s.clave, 'segundo', p.requiere_segundo_factor,
                'confirmada', au.email_confirmed_at is not null)::text
              from public.personal p join public.servicios s on s.id = p.servicio_id
              join public.unidades u on u.id = p.unidad_id join auth.users au on au.id = p.auth_user_id
             where p.tipo = 'jefe' and p.auth_user_id is not null`),
    );
    expect(fila).toEqual({
      zona: "America/Merida",
      clave: "traumatologia-y-ortopedia",
      segundo: true,
      confirmada: true, // confirmada por el servidor, sin depender del correo
    });
    jefe = ctx;
  });

  test("piso sin semilla: el médico de base entra con su enlace, ingresa y agrega un estudio", async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    test.skip(!jefe, "la instalación no quedó");
    await pisoTrasPrimerArranque(jefe!, browser);
  });

  test("una vez instalada, /instalar no existe aunque el código siga puesto", async ({
    request,
  }) => {
    expect((await request.get("/instalar")).status()).toBe(404);
  });

  test("recuperación de emergencia: código de un solo uso, contraseña y passkey nuevas, aviso en Jefatura", async ({
    browser,
  }) => {
    test.skip(RECUPERACION === "", "sin RECUPERACION_CODIGO en esta corrida");
    const ctx = await browser.newContext({
      baseURL: LOCAL,
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    // Otro teléfono (otra passkey): la anterior se perdió.
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    const recuperar = async (codigo: string, correo: string) => {
      await page.getByLabel("Código de recuperación").fill(codigo);
      await page.getByLabel("Correo de tu cuenta").fill(correo);
      await page.getByLabel("Contraseña nueva").fill("Contraseña-nueva-de-prueba");
      await page.getByLabel("Escríbela otra vez").fill("Contraseña-nueva-de-prueba");
      // Espera la respuesta de ESTE envío: el aviso de error del intento anterior sigue a la
      // vista, así que esperar el texto no basta y el envío siguiente se cruzaba con éste
      // (intermitente: llenaba el formulario mientras el anterior aún respondía).
      await Promise.all([
        page.waitForResponse(
          (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/recuperar-jefe",
        ),
        page.getByRole("button", { name: "Recuperar acceso" }).click(),
      ]);
    };
    await page.goto(`${LOCAL}/recuperar-jefe`);
    // Tras un rechazo, el formulario vuelve a estar listo (fuera de «Recuperando…» y vaciado por
    // React) antes de llenarlo otra vez.
    const listo = () =>
      expect(page.getByRole("button", { name: "Recuperar acceso" })).toBeEnabled();
    await recuperar(`${RECUPERACION}-equivocado`, "duenio@ejemplo.test");
    await expect(page.getByText("No se pudo recuperar el acceso")).toBeVisible();
    await listo();
    await recuperar(RECUPERACION, "otra-persona@ejemplo.test");
    await expect(page.getByText("No se pudo recuperar el acceso")).toBeVisible();
    await listo();
    expect(psql("select count(*) from privado.recuperaciones_usadas")).toBe("0"); // no se gastó

    await recuperar(RECUPERACION, "duenio@ejemplo.test");
    await expect(page).toHaveURL(/\/entrar\/segundo-factor/);
    await page.getByRole("button", { name: "Registrar huella o cara" }).click();
    await expect(page).toHaveURL(/\/jefatura$/);
    await expect(
      page.getByText("Se restableció tu acceso con el código de recuperación"),
    ).toBeVisible();
    expect(
      psql(`select count(*) from privado.credenciales_webauthn c join public.personal p
              on p.auth_user_id = c.auth_user_id where p.tipo = 'jefe' and c.revocada_en is null`),
    ).toBe("1"); // solo la nueva

    // Un solo uso: con el mismo código, la ruta ya no existe.
    expect((await page.request.get(`${LOCAL}/recuperar-jefe`)).status()).toBe(404);
    await ctx.close();
  });
});
