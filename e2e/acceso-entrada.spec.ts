import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  abrirHospital,
  crearCodigo,
  elegirNombre,
  equipoNuevo,
  escribirPin,
  nombreDelHospital,
  sembrarHospital,
} from "./apoyo/entrada";
import { darFoto } from "./apoyo/mi-acceso";
import {
  darPin,
  envejecerSesion,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  sembrarServicio,
  type Jefatura,
} from "./apoyo/supabase";

// Entrada en un equipo nuevo (tanda 2b de Acceso; docs/especificacion/acceso.md §2–§5 y la
// maqueta A, B, C y E): dirección fija del hospital, nombre + PIN de 6, respuestas parejas,
// pausa, máximo 2 equipos, código de la hoja → crear PIN, código de PIN y la unidad vecina.
// Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);

// WebAuthn no acepta una IP como rpID: las pruebas con passkey van por http://localhost.
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;

/** Autenticador de plataforma virtual con verificación de usuario (como Face ID o huella). */
async function autenticadorVirtual(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return { cdp, authenticatorId };
}

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

function sesionesDe(personaId: string) {
  return psql(`select origen || ':' || recordado || ':' || (revocada_en is null)
                 from public.sesiones_dispositivo
                where personal_declarado_id = '${personaId}' and nombre_fijo
                order by creado_en`)
    .split("\n")
    .filter(Boolean);
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

/** Crea el PIN de 6 en el flujo de dos pasos (se envía solo al sexto número). */
async function crearPin(page: Page, pin: string) {
  await expect(page.getByText("PIN nuevo", { exact: true })).toBeVisible();
  await escribirPin(page, pin);
  await expect(page.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
  await escribirPin(page, pin);
}

test("nombre + PIN en un equipo nuevo: queda recordado y entra a su pantalla", async ({ page }) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  darFoto(residente); // Con foto: «Tu foto» se prueba en acceso-mi-acceso.spec.ts.
  darPin(residente, PIN_DE_PRUEBA);

  await abrirHospital(page, hospital);
  await expect(page.getByRole("heading", { name: nombreDelHospital(s.servicioId) })).toBeVisible();
  // Nunca la lista completa: con menos de 3 letras no sale nadie.
  await page.getByLabel("Escribe tu nombre").fill("Re");
  await expect(page.getByText("Escribe al menos 3 letras de tu nombre o apellido.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Coincidencias" })).toHaveCount(0);

  await elegirNombre(page, s.residente, "resid");
  await escribirPin(page, PIN_DE_PRUEBA);
  await expect(page.getByRole("heading", { name: "Listo" })).toBeVisible();
  await expect(
    page.getByText("Este teléfono queda recordado. La próxima vez entra con un toque."),
  ).toBeVisible();
  // El boleto nunca llega al navegador: solo cookies de sesión, del equipo y del hospital.
  const nombres = (await page.context().cookies()).map((c) => c.name);
  expect(nombres.some((n) => /boleto/i.test(n))).toBe(false);
  expect(nombres).toContain("gd_equipo");
  expect(nombres).toContain("gd_hospital");

  // Sin autenticador en este navegador no se ofrece la huella: «Empezar».
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(sesionesDe(residente)).toEqual(["pin:true:true"]);

  // Al volver a la dirección del hospital, este teléfono sigue a su pantalla.
  await page.goto(`/h/${hospital}`);
  await expect(page).toHaveURL(/\/hoy$/);
});

test("respuestas parejas: PIN mal, sin PIN y persona de otro hospital dicen lo mismo", async ({
  page,
  browser,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  darPin(await idDe(s.servicioId, s.residente), PIN_DE_PRUEBA);
  // El médico de base no tiene PIN.

  await abrirHospital(page, hospital);
  await elegirNombre(page, s.residente, "resid");
  await escribirPin(page, "975318");
  await expect(
    page.getByRole("alert").filter({ hasText: "Nombre o PIN incorrectos." }),
  ).toBeVisible();

  await page.getByRole("button", { name: "No soy yo" }).click();
  await elegirNombre(page, s.medico, "médi");
  await escribirPin(page, "975318");
  await expect(
    page.getByRole("alert").filter({ hasText: "Nombre o PIN incorrectos." }),
  ).toBeVisible();

  // La vecina (otra unidad) no aparece en la búsqueda de este hospital.
  const vecina = await sembrarServicio();
  const otro = await equipoNuevo(browser);
  await abrirHospital(otro.page, hospital);
  await otro.page.getByLabel("Escribe tu nombre").fill(vecina.residente);
  await expect(otro.page.getByText("Sin coincidencias. Revisa cómo lo escribiste.")).toBeVisible();
  await otro.contexto.close();
});

test("5 fallos pausan ese nombre con su cuenta regresiva", async ({ page }) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  darPin(await idDe(s.servicioId, s.residente), PIN_DE_PRUEBA);

  await abrirHospital(page, hospital);
  await elegirNombre(page, s.residente, "resid");
  for (let i = 0; i < 4; i++) {
    await escribirPin(page, "975318");
    await expect(
      page.getByRole("alert").filter({ hasText: "Nombre o PIN incorrectos." }),
    ).toBeVisible();
    await escribirPin(page, "");
  }
  await escribirPin(page, "975318");
  await expect(page.getByRole("heading", { name: "Demasiados intentos" })).toBeVisible();
  await expect(page.getByText(/Vuelve a intentar en (9|10) min\./)).toBeVisible();
  await expect(
    page.getByText("Mientras tanto, no se puede entrar con ese nombre desde aquí."),
  ).toBeVisible();
});

test("tercer equipo: cerrar uno de los otros dos o entrar solo esta vez", async ({ browser }) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  darFoto(residente); // Con foto: «Tu foto» se prueba en acceso-mi-acceso.spec.ts.
  darPin(residente, PIN_DE_PRUEBA);

  const equipos = [];
  for (let i = 0; i < 2; i++) {
    const e = await equipoNuevo(browser);
    await abrirHospital(e.page, hospital);
    await elegirNombre(e.page, s.residente, "resid");
    await escribirPin(e.page, PIN_DE_PRUEBA);
    await expect(e.page.getByRole("heading", { name: "Listo" })).toBeVisible();
    equipos.push(e);
  }
  await expect(equipos[1].page.getByText("Le avisamos a tu otro teléfono")).toBeVisible();

  // El tercero entra «solo esta vez» hasta que cierre uno.
  const tercero = await equipoNuevo(browser);
  await abrirHospital(tercero.page, hospital);
  await elegirNombre(tercero.page, s.residente, "resid");
  await escribirPin(tercero.page, PIN_DE_PRUEBA);
  await expect(tercero.page.getByRole("heading", { name: "Ya tienes 2 equipos" })).toBeVisible();
  await expect(tercero.page.getByRole("button", { name: "Entrar solo esta vez" })).toBeVisible();
  expect(sesionesDe(residente)).toEqual(["pin:true:true", "pin:true:true", "pin:false:true"]);

  await tercero.page.getByRole("button", { name: "Cerrar" }).first().click();
  await expect(tercero.page.getByRole("heading", { name: "Listo" })).toBeVisible();
  expect(sesionesDe(residente)).toEqual(["pin:true:false", "pin:true:true", "pin:true:true"]);

  // Un cuarto entra solo esta vez.
  const cuarto = await equipoNuevo(browser);
  await abrirHospital(cuarto.page, hospital);
  await elegirNombre(cuarto.page, s.residente, "resid");
  await escribirPin(cuarto.page, PIN_DE_PRUEBA);
  await cuarto.page.getByRole("button", { name: "Entrar solo esta vez" }).click();
  await expect(cuarto.page).toHaveURL(/\/hoy$/);
  expect(sesionesDe(residente).at(-1)).toBe("pin:false:true");

  for (const e of [...equipos, tercero, cuarto]) await e.contexto.close();
});

test("código de la hoja por QR: «Sí, soy yo», PIN obvio rechazado, crear PIN y listo", async ({
  page,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  darFoto(residente); // Con foto: «Tu foto» se prueba en acceso-mi-acceso.spec.ts.
  const codigo = crearCodigo(residente, "alta");

  await abrirHospital(page, hospital, `${codigo.slice(0, 4)}-${codigo.slice(4)}`);
  // El código no se queda en la dirección.
  expect(page.url()).not.toContain(codigo);
  await expect(page.getByRole("heading", { name: `Hola, ${s.residente}` })).toBeVisible();
  await page.getByRole("button", { name: "Sí, soy yo" }).click();
  await expect(page).toHaveURL(/\/bienvenida$/);
  await expect(page.getByRole("heading", { name: "Crea tu PIN" })).toBeVisible();

  await escribirPin(page, "123456");
  await expect(
    page.getByRole("alert").filter({ hasText: "Ese PIN es fácil de adivinar. Prueba con otro." }),
  ).toBeVisible();
  await escribirPin(page, "");
  await crearPin(page, PIN_DE_PRUEBA);
  // Sin autenticador en este navegador: sin el paso de la huella.
  await expect(page.getByRole("heading", { name: /^Listo, / })).toBeVisible();
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(sesionesDe(residente)).toEqual(["codigo:true:true"]);
  expect(psql(`select version from privado.pines where personal_id = '${residente}'`)).toBe("2");

  // El mismo código ya no sirve.
  const otro = await page
    .context()
    .browser()!
    .newContext({
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
  const p2 = await otro.newPage();
  await abrirHospital(p2, hospital);
  await p2.getByRole("button", { name: "Tengo un código" }).click();
  await p2.getByLabel("Código de tu hoja").fill(codigo);
  await p2.getByRole("button", { name: "Continuar" }).click();
  await expect(p2.getByRole("heading", { name: "Este código ya se usó" })).toBeVisible();
  await otro.close();
});

test("la jefatura da el código de la hoja desde la ficha y la persona lo escribe", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const hospital = sembrarHospital(j.servicioId);
  await entrarJefe(page, j);
  await page.goto("/jefatura/residentes");
  await page.locator("tr[data-clave]", { hasText: j.residente }).locator("td").nth(3).click();
  const ficha = page.getByRole("complementary", { name: j.residente });
  await ficha.getByRole("button", { name: "Código para crear su PIN" }).click();
  const fila = ficha.getByText(/^[ACDEFGHJKMNPQRTUVWXY34679]{4}-[ACDEFGHJKMNPQRTUVWXY34679]{4}$/);
  await expect(fila).toBeVisible();
  const codigo = ((await fila.textContent()) ?? "").trim();

  const tel = await equipoNuevo(browser);
  await abrirHospital(tel.page, hospital);
  await tel.page.getByRole("button", { name: "Tengo un código" }).click();
  await tel.page.getByLabel("Código de tu hoja").fill(codigo.toLowerCase().replace("-", ""));
  await tel.page.getByRole("button", { name: "Continuar" }).click();
  await expect(tel.page.getByRole("heading", { name: `Hola, ${j.residente}` })).toBeVisible();
  // «No soy yo» no gasta el código.
  await tel.page.getByRole("button", { name: "No soy yo" }).click();
  await expect(
    tel.page.getByRole("heading", { name: "Ese código es de otra persona" }),
  ).toBeVisible();
  await tel.page.getByRole("button", { name: "Ir a la entrada" }).click();
  await tel.page.getByRole("button", { name: "Tengo un código" }).click();
  await tel.page.getByLabel("Código de tu hoja").fill(codigo);
  await tel.page.getByRole("button", { name: "Continuar" }).click();
  await tel.page.getByRole("button", { name: "Sí, soy yo" }).click();
  await expect(tel.page).toHaveURL(/\/bienvenida$/);

  // Uno nuevo (aún no crea su PIN) y «Anular este código»: deja de servir.
  await ficha.getByRole("button", { name: "Código para crear su PIN" }).click();
  await expect(fila).not.toHaveText(codigo);
  await ficha.getByRole("button", { name: "Anular este código" }).click();
  await expect(ficha.getByRole("button", { name: "Anular este código" })).toHaveCount(0);
  const persona = await idDe(j.servicioId, j.residente);
  expect(
    psql(`select count(*) from privado.codigos_acceso
           where personal_id = '${persona}' and usado_en is null and anulado_en is null`),
  ).toBe("0");
  await tel.contexto.close();
});

test("código de PIN de la jefatura: sin su teléfono crea un PIN nuevo", async ({ page }) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  darFoto(residente); // Con foto: «Tu foto» se prueba en acceso-mi-acceso.spec.ts.
  darPin(residente, PIN_DE_PRUEBA);
  const codigo = crearCodigo(residente, "pin");

  await abrirHospital(page, hospital);
  await page.getByRole("button", { name: "Olvidé mi PIN" }).click();
  await expect(page.getByText("Pídele un código al jefe o al suplente.")).toBeVisible();
  await page.getByRole("button", { name: "Ya tengo el código" }).click();
  // Uno que no sirve: misma respuesta para inexistente, vencido o usado.
  await page.getByLabel("Código de 6 caracteres").fill("AAAAAA");
  await expect(
    page.getByText("Ese código no sirve. Puede estar mal escrito, ya usado o vencido. Pide otro."),
  ).toBeVisible();
  await page.getByLabel("Código de 6 caracteres").fill(codigo.toLowerCase());
  await expect(page.getByRole("heading", { name: `Hola, ${s.residente}` })).toBeVisible();
  await crearPin(page, "135792");
  await expect(
    page.getByText("Ya puedes entrar con tu PIN nuevo. Este teléfono queda recordado."),
  ).toBeVisible();
  expect(sesionesDe(residente)).toEqual(["codigo:true:true"]);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/hoy$/);

  // El PIN de antes ya no entra; el nuevo sí.
  const ctx = await page
    .context()
    .browser()!
    .newContext({
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
  const otro = await ctx.newPage();
  await abrirHospital(otro, hospital);
  await elegirNombre(otro, s.residente, "resid");
  await escribirPin(otro, PIN_DE_PRUEBA);
  await expect(
    otro.getByRole("alert").filter({ hasText: "Nombre o PIN incorrectos." }),
  ).toBeVisible();
  await escribirPin(otro, "");
  await escribirPin(otro, "135792");
  await expect(otro.getByRole("heading", { name: "Listo" })).toBeVisible();
  await ctx.close();
});

test("la unidad vecina no entra con el código ni con la dirección de este hospital", async ({
  page,
}) => {
  const a = await sembrarServicio();
  const b = await sembrarServicio();
  const hospitalA = sembrarHospital(a.servicioId);
  const vecina = await idDe(b.servicioId, b.residente);
  const codigoB = crearCodigo(vecina, "alta");

  await abrirHospital(page, hospitalA);
  await page.getByRole("button", { name: "Tengo un código" }).click();
  await page.getByLabel("Código de tu hoja").fill(codigoB);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(
    page.getByText("Ese código no sirve. Puede estar mal escrito, ya usado o vencido. Pide otro."),
  ).toBeVisible();
  expect(sesionesDe(vecina)).toEqual([]);

  // Una dirección que no es de ningún hospital no deja nada recordado.
  const ctx = await page
    .context()
    .browser()!
    .newContext({
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
  const nuevo = await ctx.newPage();
  await nuevo.goto("/h/no-existe-e2e");
  await expect(nuevo).toHaveURL(/\/entrada$/);
  await expect(
    nuevo.getByRole("heading", { name: "Abre la dirección de tu hospital" }),
  ).toBeVisible();
  expect((await ctx.cookies()).map((c) => c.name)).not.toContain("gd_hospital");
  await ctx.close();
});

test("huella: se activa al entrar y abre otro equipo sin escribir nada; «Usar mi PIN» y olvido", async ({
  browser,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  darFoto(residente); // Con foto: «Tu foto» se prueba en acceso-mi-acceso.spec.ts.
  darPin(residente, PIN_DE_PRUEBA);

  // Teléfono A: nombre + PIN y «Activar» la huella o cara.
  const a = await equipoNuevo(browser);
  const va = await autenticadorVirtual(a.contexto, a.page);
  await a.page.goto(`${LOCAL}/h/${hospital}`);
  await expect(a.page).toHaveURL(/\/entrada$/);
  await elegirNombre(a.page, s.residente, "resid");
  await escribirPin(a.page, PIN_DE_PRUEBA);
  await expect(a.page.getByText("Abrir con huella o cara en este teléfono")).toBeVisible();
  await a.page.getByRole("button", { name: "Activar" }).click();
  await expect(a.page).toHaveURL(/\/hoy$/);

  // Equipo B con la misma passkey (sincronizada en su cuenta de Apple o Google).
  const { credentials } = await va.cdp.send("WebAuthn.getCredentials", {
    authenticatorId: va.authenticatorId,
  });
  expect(credentials).toHaveLength(1);
  expect(credentials[0].isResidentCredential).toBe(true);
  const b = await equipoNuevo(browser);
  const vb = await autenticadorVirtual(b.contexto, b.page);
  await vb.cdp.send("WebAuthn.addCredential", {
    authenticatorId: vb.authenticatorId,
    credential: credentials[0],
  });
  await b.page.goto(`${LOCAL}/h/${hospital}`);
  await b.page.getByRole("button", { name: "Entrar con huella o cara" }).click();
  await expect(b.page).toHaveURL(/\/hoy$/);
  expect(sesionesDe(residente)).toEqual(["pin:true:true", "passkey:true:true"]);
  await b.page.waitForLoadState("networkidle");

  // Bloqueado: huella o, de respaldo, su PIN; y «Olvidé mi PIN» con la huella.
  const sesionB = psql(`select id from public.sesiones_dispositivo
                         where personal_declarado_id = '${residente}' and origen = 'passkey'`);
  envejecerSesion(sesionB, 16);
  await b.page.goto(`${LOCAL}/hoy`);
  await expect(b.page).toHaveURL(/\/desbloquear/);
  await expect(b.page.getByRole("button", { name: "Entrar con huella o cara" })).toBeVisible();
  await b.page.getByRole("button", { name: "Usar mi PIN" }).click();
  await b.page.getByRole("button", { name: "Olvidé mi PIN" }).click();
  await b.page.getByRole("button", { name: "Continuar con huella o cara" }).click();
  await expect(b.page.getByRole("heading", { name: "Crea tu PIN nuevo" })).toBeVisible();
  await crearPin(b.page, "135792");
  await expect(b.page.getByRole("heading", { name: "PIN cambiado" })).toBeVisible();
  await b.page.getByRole("button", { name: "Listo" }).click();
  await expect(b.page).toHaveURL(/\/hoy$/);

  await a.contexto.close();
  await b.contexto.close();
});
