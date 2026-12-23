import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  compartirCodigoDe,
  esperarResultado,
  llenarPersonas,
  simularMenuDeCompartir,
  textosCompartidos,
} from "./apoyo/agregar-personas";
import { elegirNombre, escribirCodigo, escribirPin } from "./apoyo/entrada";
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
    // Tablero híbrido (17 dic): sin cifra, el valor va en gris («—») y el detalle dice «Ninguno».
    await expect(page.locator("[data-bloque='piso'] [data-cifra='graves']")).toContainText(
      "Ninguno",
    );
    await expect(
      page.getByText("Sin rol de guardias: la guardia de hoy se ve cuando lo configures."),
    ).toBeVisible();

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

  // Auditoría de arranque (G5): el flujo NUEVO de punta a punta en un despliegue vacío, sin sembrar
  // nada del acceso por psql. La dirección del hospital nació sola con /instalar (0822).
  test("despliegue vacío: el jefe ve su dirección, agrega a una persona, le comparte su código, ella crea su PIN por /h/ y luego entra en un equipo nuevo con nombre y PIN", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    test.skip(!jefe, "la instalación no quedó");
    expect(psql("select count(*) from privado.codigos_hospital where revocado_en is null")).toBe(
      "1",
    );
    expect(
      psql("select count(*) from privado.transicion_acceso where enlaces_hasta is not null"),
    ).toBe("0"); // el plazo de los enlaces no corre todavía (0823)
    const page = await jefe!.newPage();
    await simularMenuDeCompartir(page);
    await page.goto(`${LOCAL}/jefatura/accesos`);
    await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
    // La dirección, a la vista, y ningún aviso rojo: todo lo de fuera está puesto.
    const direccion = ((await page.locator("[data-direccion]").textContent()) ?? "").trim();
    const hospital = /\/h\/([a-z0-9-]+)$/.exec(direccion)?.[1];
    expect(hospital).toMatch(/^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$/);
    await expect(page.locator("[data-faltas-del-acceso]")).toHaveCount(0);

    const nombre = "Dra. Primera Persona Prueba";
    await page.locator("[data-agregar-personas]:visible").click();
    const alta = page.getByRole("dialog", { name: "Agregar personas" });
    await alta.getByRole("button", { name: "Médico de base" }).click();
    await llenarPersonas(alta, [{ nombre }]);
    await alta.getByRole("button", { name: "Vista previa (1)" }).click();
    const previa = page.getByRole("dialog", { name: "Revisa antes de enviar" });
    // Sin teléfono no se manda nada: queda en «Faltan por entregar», para compartirlo a mano.
    await previa.getByRole("button", { name: "Agregar y enviar códigos" }).click();
    const resultado = await esperarResultado(page, /1 persona agregada/);
    await compartirCodigoDe(page, resultado, nombre);
    const [mensaje] = await textosCompartidos(page);
    expect(mensaje).toContain(`/h/${hospital}`);
    const codigo = /Tu código: (\d{4})\n/.exec(mensaje)?.[1];
    expect(codigo).toBeTruthy();

    // Ella, en su teléfono: la dirección, «Tengo un código», su nombre, el código y su PIN de 6.
    const telefono = await browser.newContext({
      baseURL: LOCAL,
      viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const tel = await telefono.newPage();
    await tel.goto(`/h/${hospital}`);
    await expect(tel).toHaveURL(/\/entrada$/);
    await tel.getByRole("button", { name: "Tengo un código" }).click();
    await escribirCodigo(tel, nombre, codigo!);
    await expect(tel.getByRole("heading", { name: `Hola, ${nombre}` })).toBeVisible();
    await tel.getByRole("button", { name: "Continuar" }).click();
    await expect(tel).toHaveURL(/\/bienvenida$/);
    await escribirPin(tel, "482615");
    await expect(tel.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
    await escribirPin(tel, "482615");
    await expect(tel.getByRole("heading", { name: "Tu foto" })).toBeVisible();
    await tel.getByRole("button", { name: "Ahora no" }).click();
    await tel.getByRole("button", { name: "Empezar" }).click();
    await expect(tel).not.toHaveURL(/\/(entrada|bienvenida)$/, { timeout: 15_000 });
    expect(
      psql(`select count(*) from privado.pines k join public.personal p on p.id = k.personal_id
             where p.nombre_completo = '${nombre}' and k.hash is not null and k.version = 2`),
    ).toBe("1");
    // La entrada nueva ya funcionó: ahora sí corre el plazo de 30 días (0823).
    expect(
      psql(`select count(*) from privado.transicion_acceso
             where enlaces_hasta between current_date + 29 and current_date + 31`),
    ).toBe("1");
    await telefono.close();

    // Y en un equipo NUEVO (otro teléfono, otra red): la dirección, su nombre y su PIN, y adentro.
    const otro = await browser.newContext({
      baseURL: LOCAL,
      viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const tel2 = await otro.newPage();
    await tel2.goto(`/h/${hospital}`);
    await expect(tel2).toHaveURL(/\/entrada$/);
    await elegirNombre(tel2, nombre, "primera persona");
    await escribirPin(tel2, "482615");
    await expect(tel2.getByRole("heading", { name: "Listo" })).toBeVisible();
    await tel2.getByRole("button", { name: /^(Ahora no|Empezar)$/ }).click();
    await expect(tel2).not.toHaveURL(/\/(entrada|bienvenida)$/, { timeout: 15_000 });
    expect(
      psql(`select count(*) from public.sesiones_dispositivo s join public.personal p
              on p.id = s.personal_declarado_id
             where p.nombre_completo = '${nombre}' and s.revocada_en is null and s.origen = 'pin'`),
    ).toBe("1");
    await otro.close();
    await page.close();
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
    // El tablero agrupa los avisos de acceso en un renglón; el aviso de la recuperación está ahí.
    await page.getByRole("button", { name: /avisos? de acceso/ }).click();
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
