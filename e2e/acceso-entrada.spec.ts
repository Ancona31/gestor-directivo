import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  abrirHospital,
  crearCodigo,
  escribirCodigo,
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
  sembrarServicio,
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

test("los fallos de otros desde la misma red no le cierran la puerta al dueño; rotar de lugar no da intentos de más", async ({
  page,
  browser,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  darPin(residente, PIN_DE_PRUEBA);

  // Un compañero, desde la red del hospital, se equivoca 4 veces con su nombre.
  await abrirHospital(page, hospital);
  await elegirNombre(page, s.residente, "resid");
  for (let i = 0; i < 4; i++) {
    await escribirPin(page, "975318");
    await expect(
      page.getByRole("alert").filter({ hasText: "Nombre o PIN incorrectos." }),
    ).toBeVisible();
    await escribirPin(page, "");
  }
  expect(
    psql(`select pausado_hasta is null from privado.pin_fallos
           where personal_id = '${residente}' and clase = 'otros'`),
  ).toBe("t");
  // El dueño, desde la misma red, escribe su PIN y entra (0825: el primer intento desde una red
  // frenada se comprueba enseguida).
  await escribirPin(page, PIN_DE_PRUEBA);
  await expect(page.getByRole("heading", { name: "Listo" })).toBeVisible();

  // Un atacante desde otro lugar: 4 fallos libres; el quinto desde ahí ya no cuenta contra ella
  // («frenado») y el sexto ni se comprueba («en espera»).
  const otro = await equipoNuevo(browser);
  await abrirHospital(otro.page, hospital);
  await elegirNombre(otro.page, s.residente, "resid");
  for (let i = 0; i < 4; i++) {
    await escribirPin(otro.page, "975318");
    await expect(
      otro.page.getByRole("alert").filter({ hasText: "Nombre o PIN incorrectos." }),
    ).toBeVisible();
    await escribirPin(otro.page, "");
  }
  await escribirPin(otro.page, "975318");
  await expect(
    otro.page.getByRole("alert").filter({ hasText: /el siguiente, en 2 h\./ }),
  ).toBeVisible();
  await escribirPin(otro.page, "");
  await escribirPin(otro.page, "975319");
  await expect(
    otro.page.getByRole("alert").filter({ hasText: /Podrás intentar desde aquí en 2 h/ }),
  ).toBeVisible();
  await otro.contexto.close();
  expect(
    psql(`select fallos_desde_ok || ' ' || (pausado_hasta is null)::text from privado.pin_fallos
           where personal_id = '${residente}' and clase = 'otros'`),
  ).toBe("4 true");
  // Rotar de lugar no da intentos de más: el quinto fallo libre (desde un tercer lugar) pausa.
  const tercero = await equipoNuevo(browser);
  await abrirHospital(tercero.page, hospital);
  await elegirNombre(tercero.page, s.residente, "resid");
  await escribirPin(tercero.page, "975318");
  await expect(tercero.page.getByRole("heading", { name: "Demasiados intentos" })).toBeVisible();
  await expect(tercero.page.getByText(/Vuelve a intentar en (9|10) min\./)).toBeVisible();
  await tercero.contexto.close();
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

test("código de la hoja por QR: «Hola», PIN obvio rechazado, crear PIN y listo", async ({
  page,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  darFoto(residente); // Con foto: «Tu foto» se prueba en acceso-mi-acceso.spec.ts.
  const codigo = crearCodigo(residente, "alta");

  await abrirHospital(page, hospital, { persona: residente, codigo });
  // El código no se queda en la dirección (el fragmento se borra).
  expect(page.url()).not.toContain(codigo);
  await expect(page.getByRole("heading", { name: `Hola, ${s.residente}` })).toBeVisible();
  await expect(page.getByText("Vamos a crear tu PIN. Toma 1 minuto.")).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();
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
  await escribirCodigo(p2, s.residente, codigo, "resid");
  await expect(p2.getByRole("heading", { name: "Este código ya se usó" })).toBeVisible();
  await otro.close();
});

test("«Tengo un código»: nombre primero, 4 números, intentos restantes y anulado al quinto", async ({
  page,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  const medico = await idDe(s.servicioId, s.medico);
  const codigo = crearCodigo(residente, "alta");
  crearCodigo(medico, "alta");

  await abrirHospital(page, hospital);
  await page.getByRole("button", { name: "Tengo un código" }).click();
  await expect(page.getByText("Primero, escribe tu nombre.")).toBeVisible();
  await page.getByLabel("Tu nombre").fill("resid");
  await page.getByRole("button", { name: new RegExp(`^${s.residente}`) }).click();
  await expect(
    page.getByText(
      "Escribe el código de 4 números que te llegó por Telegram o que te dio la jefatura.",
    ),
  ).toBeVisible();
  const campo = page.getByLabel("Código de 4 números");
  await expect(campo).toHaveAttribute("autocomplete", "one-time-code");
  await expect(campo).toHaveAttribute("inputmode", "numeric");
  await expect(campo).toHaveAttribute("maxlength", "4");
  await expect(campo).toHaveAttribute("placeholder", "0000");
  await campo.fill(codigo);
  await expect(campo).toHaveValue(codigo);
  await page.getByRole("button", { name: "No me llegó el código" }).click();
  await expect(page.getByText(/Revisa el chat «Verification Codes» en Telegram/)).toBeVisible();

  // El código de otra persona no sirve aquí (y cuenta como intento).
  const otro = codigo === "0000" ? "1111" : "0000";
  for (const restantes of [4, 3, 2, 1]) {
    await campo.fill(otro);
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(
      page.getByText(
        `Ese código no es correcto. Te ${restantes === 1 ? "queda 1 intento" : `quedan ${restantes} intentos`}.`,
      ),
    ).toBeVisible();
  }
  await campo.fill(otro);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Ese código ya no sirve" })).toBeVisible();
  await expect(
    page.getByText(/Hubo 5 intentos fallidos y lo anulamos por seguridad/),
  ).toBeVisible();
  expect(
    psql(`select anulado_motivo from privado.codigos_acceso where personal_id = '${residente}'
           order by creado_en desc limit 1`),
  ).toBe("fallos");
  // El bueno ya no sirve: lo dice igual.
  await page.getByRole("button", { name: "Ir a la entrada" }).click();
  await page.getByRole("button", { name: "Tengo un código" }).click();
  await escribirCodigo(page, s.residente, codigo, "resid");
  await expect(page.getByRole("heading", { name: "Ese código ya no sirve" })).toBeVisible();
  expect(sesionesDe(residente)).toEqual([]);
});

test("«Tengo un código»: código vencido", async ({ page }) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  const codigo = crearCodigo(residente, "alta");
  psql(`update privado.codigos_acceso set creado_en = now() - interval '8 days',
          vence_en = now() - interval '1 minute' where personal_id = '${residente}'`);
  await abrirHospital(page, hospital);
  await page.getByRole("button", { name: "Tengo un código" }).click();
  await escribirCodigo(page, s.residente, codigo, "resid");
  await expect(page.getByRole("heading", { name: "Este código venció" })).toBeVisible();
  await expect(page.getByText("Pide a la jefatura que te mande uno nuevo.")).toBeVisible();
});

// «La jefatura da el código de la hoja y la persona lo escribe» vive ahora en
// e2e/acceso-jefatura.spec.ts (Jefatura › Accesos sustituyó la sección de la ficha de Plantilla).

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
  // Nombre primero; luego el campo de 4 números (maqueta de Telegram, 4B).
  await page.getByLabel("Tu nombre").fill("resid");
  await page.getByRole("button", { name: new RegExp(`^${s.residente}`) }).click();
  await expect(
    page.getByText("Escribe el código de 4 números que te mandó la jefatura. Dura 10 minutos."),
  ).toBeVisible();
  const otroCodigo = codigo === "0000" ? "1111" : "0000";
  await page.getByLabel("Código de 4 números").fill(otroCodigo);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Ese código no es correcto. Te quedan 4 intentos.")).toBeVisible();
  await page.getByLabel("Código de 4 números").fill(codigo);
  await page.getByRole("button", { name: "Continuar" }).click();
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

for (const cerrada of [false, true])
  test(`código de PIN: si el PIN nuevo no se guarda, ${cerrada ? "y le cierran la sesión, le dice que pida otro" : "lo dice y se repite sin otro código"}`, async ({
    page,
  }) => {
    const s = await sembrarServicio();
    const hospital = sembrarHospital(s.servicioId);
    const residente = await idDe(s.servicioId, s.residente);
    darFoto(residente);
    darPin(residente, PIN_DE_PRUEBA);
    const codigo = crearCodigo(residente, "pin");
    const pinEnLaBase = () =>
      psql(`select md5(hash) from privado.pines where personal_id = '${residente}'`);
    const antes = pinEnLaBase();
    // La base falla solo al guardar el PIN de esta persona.
    const falla = `falla_${residente.replaceAll("-", "")}`;
    psql(`create function privado.${falla}() returns trigger language plpgsql as
          $f$ begin raise exception 'falla de prueba'; end $f$;
        create trigger ${falla} before insert or update on privado.pines
          for each row when (new.personal_id = '${residente}') execute function privado.${falla}()`);
    try {
      await abrirHospital(page, hospital);
      await page.getByRole("button", { name: "Olvidé mi PIN" }).click();
      await page.getByRole("button", { name: "Ya tengo el código" }).click();
      await page.getByLabel("Tu nombre").fill("resid");
      await page.getByRole("button", { name: new RegExp(`^${s.residente}`) }).click();
      await page.getByLabel("Código de 4 números").fill(codigo);
      await page.getByRole("button", { name: "Continuar" }).click();
      await crearPin(page, "135792");
      await expect(page.getByText("Tu PIN nuevo no se guardó. Escríbelo otra vez.")).toBeVisible();
      await crearPin(page, "135792");
      await expect(page.getByText("No se pudo guardar. Vuelve a intentarlo.")).toBeVisible();
      expect(pinEnLaBase()).toBe(antes);
      if (cerrada) {
        psql(`update public.sesiones_dispositivo set revocada_en = now()
             where personal_declarado_id = '${residente}'`);
        await crearPin(page, "135792");
        await expect(
          page.getByText("Tu PIN nuevo no se guardó y este código ya se usó. Pide otro."),
        ).toBeVisible();
        return;
      }
    } finally {
      psql(`drop function privado.${falla}() cascade`);
    }
    await crearPin(page, "135792");
    await expect(page.getByText("Ya puedes entrar con tu PIN nuevo.")).toBeVisible();
    expect(pinEnLaBase()).not.toBe(antes);
    await page.getByRole("button", { name: "Empezar" }).click();
    await expect(page).toHaveURL(/\/hoy$/);
  });

test("la unidad vecina no entra con el código ni con la dirección de este hospital", async ({
  page,
}) => {
  const a = await sembrarServicio();
  const b = await sembrarServicio();
  const hospitalA = sembrarHospital(a.servicioId);
  const vecina = await idDe(b.servicioId, b.residente);
  const codigoB = crearCodigo(vecina, "alta");

  // La persona de B no aparece en A; y su QR (persona + código) no entra por la dirección de A.
  await abrirHospital(page, hospitalA, { persona: vecina, codigo: codigoB });
  await expect(page.getByRole("heading", { name: "Tengo un código" })).toBeVisible();
  await expect(
    page.getByText("El código del QR no sirve. Escribe tu nombre y el código."),
  ).toBeVisible();
  await page.getByLabel("Tu nombre").fill(b.residente);
  await expect(page.getByText("Sin coincidencias. Revisa cómo lo escribiste.")).toBeVisible();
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

// Compatibilidad (segunda auditoría, G5): el resto de la suite siembra como la app de hoy (PIN con
// la versión real de la pimienta y códigos con la suya). Aquí, lo de antes: un PIN de 6 de antes
// de 0815 (versión 1) y un código sin versión (como los de las altas en bloque de colegiada y
// proveedores) siguen entrando.
test("compatibilidad: un PIN de antes de 0815 y un código sin versión siguen sirviendo", async ({
  page,
  browser,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  darPin(residente, PIN_DE_PRUEBA, { version: 1 });
  await abrirHospital(page, hospital);
  await elegirNombre(page, s.residente, "resid");
  await escribirPin(page, PIN_DE_PRUEBA);
  await expect(page.getByRole("heading", { name: "Listo" })).toBeVisible();
  // Al acertar, su PIN queda con la versión de la pimienta vigente (0815).
  expect(
    psql(`select pimienta_version > 1 from privado.pines where personal_id = '${residente}'`),
  ).toBe("t");

  const medico = await idDe(s.servicioId, s.medico);
  const codigo = crearCodigo(medico, "alta", { sinVersion: true });
  const otro = await equipoNuevo(browser);
  await abrirHospital(otro.page, hospital);
  await otro.page.getByRole("button", { name: "Tengo un código" }).click();
  await escribirCodigo(otro.page, s.medico, codigo, "médi");
  await expect(otro.page.getByRole("heading", { name: `Hola, ${s.medico}` })).toBeVisible();
  await otro.contexto.close();
});
