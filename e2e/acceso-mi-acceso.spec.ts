import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  abrirHospital,
  crearCodigo,
  elegirNombre,
  equipoNuevo,
  escribirPin,
  sembrarHospital,
} from "./apoyo/entrada";
import { crearPin, darFoto, elegirFotoGenerada, sesionesDe } from "./apoyo/mi-acceso";
import {
  darPin,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarServicio,
} from "./apoyo/supabase";

// «Mi acceso» (0806) y la foto del primer ingreso (0809): docs/especificacion/acceso.md §3.4, §6 y
// §6 bis; maqueta de Acceso C1, «Foto de perfil» y H1. Datos ficticios; la foto es una imagen
// generada, nunca la de una persona.
test.skip(!haySupabase, motivoSinSupabase);

// WebAuthn no acepta una IP como rpID: las pruebas con passkey van por http://localhost.
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Autenticador de plataforma virtual con verificación de usuario (como Face ID o huella). */
async function autenticadorVirtual(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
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
}

/** Entra con el código de la hoja y deja a la persona en «Crea tu PIN». */
async function entrarConCodigo(page: Page, hospital: string, personaId: string, nombre: string) {
  const codigo = crearCodigo(personaId, "alta");
  await abrirHospital(page, hospital, { persona: personaId, codigo });
  await expect(page.getByRole("heading", { name: `Hola, ${nombre}` })).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page).toHaveURL(/\/bienvenida$/);
  await expect(page.getByRole("heading", { name: "Crea tu PIN" })).toBeVisible();
}

test("primer ingreso del residente: PIN, foto obligatoria («Elegir otra» vuelve a «Tu foto») y sin foto no entra", async ({
  page,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  await entrarConCodigo(page, hospital, residente, s.residente);
  await crearPin(page, PIN_DE_PRUEBA);

  // «Tu foto» (residente): obligatoria, sin «Ahora no».
  await expect(page.getByRole("heading", { name: "Tu foto" })).toBeVisible();
  await expect(page.getByText("Los residentes necesitan foto para entrar.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tomar foto" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ahora no" })).toHaveCount(0);

  // «Elegir otra» vuelve a «Tu foto» (tomar o galería), como la maqueta.
  await elegirFotoGenerada(page);
  await page.getByRole("button", { name: "Elegir otra" }).click();
  await expect(page.getByRole("heading", { name: "Tu foto" })).toBeVisible();
  await elegirFotoGenerada(page);
  await page.getByRole("button", { name: "Usar esta foto" }).click();

  // Sin autenticador no hay paso de huella: «Listo» con la foto ya puesta.
  await expect(page.getByText("Foto guardada")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Listo, / })).toBeVisible();
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(
    psql(`select count(*) from public.fotos_perfil
           where personal_id = '${residente}' and confirmada_en is not null and retirada_en is null`),
  ).toBe("1");

  // Sin foto no pasa (p. ej., la jefatura se la quitó): cualquier pantalla lo regresa a «Tu foto»
  // y, al ponerla, sigue a su pantalla.
  psql(`update public.fotos_perfil set retirada_en = now(), motivo_retiro = 'quitada_por_jefatura'
         where personal_id = '${residente}' and retirada_en is null`);
  await page.goto("/mi-acceso");
  await expect(page).toHaveURL(/\/bienvenida$/);
  await expect(page.getByRole("heading", { name: "Tu foto" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ahora no" })).toHaveCount(0);
  await elegirFotoGenerada(page);
  await page.getByRole("button", { name: "Usar esta foto" }).click();
  await expect(page).toHaveURL(/\/hoy$/);
});

test("primer ingreso del médico de base: la foto es opcional y «Mi acceso» la recuerda", async ({
  page,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const medico = await idDe(s.servicioId, s.medico);
  await entrarConCodigo(page, hospital, medico, s.medico);
  await crearPin(page, PIN_DE_PRUEBA);
  await expect(page.getByRole("heading", { name: "Tu foto" })).toBeVisible();
  await expect(
    page.getByText("Así te reconocen tus compañeros en el pase y en el piso."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ahora no" }).click();
  await expect(page.getByRole("heading", { name: /^Listo/ })).toBeVisible();
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/hoy$/);

  await page.goto("/mi-acceso");
  await expect(page.getByRole("button", { name: "Agregar foto" })).toBeVisible();
  await page.getByRole("button", { name: /Agrega tu foto/ }).click();
  await expect(page.getByRole("heading", { name: "Cambiar foto" })).toBeVisible();
  await elegirFotoGenerada(page);
  await page.getByRole("button", { name: "Usar esta foto" }).click();
  await expect(page.getByText("Foto actualizada.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cambiar foto" })).toBeVisible();
  // Quitarla (no es residente): vuelve el recordatorio.
  await page.getByRole("button", { name: "Cambiar foto" }).click();
  await page.getByRole("button", { name: "Quitar foto" }).click();
  await expect(page.getByText("Foto quitada.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Agrega tu foto/ })).toBeVisible();
});

test("mis equipos: este, otro «usado ayer» y uno «solo esta vez»; cerrar uno, recordar este, cambiar el PIN con el actual y cerrar todo", async ({
  page,
  browser,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const residente = await idDe(s.servicioId, s.residente);
  darPin(residente, PIN_DE_PRUEBA);
  darFoto(residente);

  // Un Android de hace 8 días, usado ayer.
  const android = await equipoNuevo(browser);
  await abrirHospital(android.page, hospital);
  await elegirNombre(android.page, s.residente, "resid");
  await escribirPin(android.page, PIN_DE_PRUEBA);
  await expect(android.page.getByRole("heading", { name: "Listo" })).toBeVisible();
  psql(`update public.sesiones_dispositivo
           set navegador = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120.0 Mobile Safari/537.36',
               creado_en = now() - interval '8 days', ultimo_uso_en = now() - interval '1 day'
         where personal_declarado_id = '${residente}';
        update privado.actividad_sesiones a set actividad_en = now() - interval '1 day',
               desbloqueada_en = now() - interval '1 day'
          from public.sesiones_dispositivo s
         where s.id = a.sesion_id and s.personal_declarado_id = '${residente}'`);
  // Una computadora, recordada.
  const pc = await equipoNuevo(browser);
  await abrirHospital(pc.page, hospital);
  await elegirNombre(pc.page, s.residente, "resid");
  await escribirPin(pc.page, PIN_DE_PRUEBA);
  await expect(pc.page.getByRole("heading", { name: "Listo" })).toBeVisible();

  // Este teléfono: el tercero, «solo esta vez».
  await abrirHospital(page, hospital);
  await elegirNombre(page, s.residente, "resid");
  await escribirPin(page, PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Entrar solo esta vez" }).click();
  await expect(page).toHaveURL(/\/hoy$/);

  await page.goto("/mi-acceso");
  await expect(page.getByRole("heading", { name: "Mis equipos · 2 de 2" })).toBeVisible();
  await expect(page.getByText("Este equipo · solo esta vez · desde hoy")).toBeVisible();
  await expect(page.getByText(/^Desde el \d+ [a-z]{3}( \d{4})? · usado ayer$/)).toBeVisible();
  await expect(page.getByText("Desde hoy · usada hoy")).toBeVisible();

  // Recordar este: sin lugar hasta cerrar uno.
  await page.getByRole("button", { name: "Recordar este equipo" }).click();
  await expect(page.getByText("Ya tienes 2 equipos. Cierra uno para recordar este.")).toBeVisible();
  await page
    .getByRole("listitem")
    .filter({ hasText: "usado ayer" })
    .getByRole("button", { name: "Cerrar" })
    .click();
  const alerta = page.getByRole("alertdialog", { name: "¿Cerrar ese equipo?" });
  await expect(
    alerta.getByText(
      "Quien lo tenga dejará de entrar. Para volver a usarlo, entra con tu nombre y PIN.",
    ),
  ).toBeVisible();
  await alerta.getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByText("Equipo cerrado.")).toBeVisible();
  await page.getByRole("button", { name: "Recordar este equipo" }).click();
  await expect(page.getByText("Este equipo queda recordado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mis equipos · 2 de 2" })).toBeVisible();
  expect(sesionesDe(residente)).toEqual([
    "pin:true:false:false",
    "pin:true:true:false",
    "pin:true:true:false",
  ]);
  await android.page.goto("/hoy");
  await expect(android.page).not.toHaveURL(/\/hoy$/);

  // Cambiar el PIN sin huella en este equipo: con el actual (primero uno equivocado).
  await page.getByRole("button", { name: "Cambiar mi PIN" }).click();
  await expect(page.getByRole("heading", { name: "Cambiar mi PIN" })).toBeVisible();
  await escribirPin(page, "000000");
  await crearPin(page, "472951");
  await expect(page.getByRole("alert").filter({ hasText: "PIN incorrecto." })).toBeVisible();
  await escribirPin(page, PIN_DE_PRUEBA);
  await crearPin(page, "472951");
  await expect(page.getByText("PIN cambiado.")).toBeVisible();
  expect(
    psql(`select count(*) from public.eventos_acceso
           where personal_id = '${residente}' and tipo = 'pin_definido' and detalle = 'cambio con el PIN actual'`),
  ).toBe("1");

  // Cerrar todos mis accesos: todos sus equipos, su PIN apagado, a la entrada.
  await page.getByRole("button", { name: "Cerrar todos mis accesos" }).click();
  const todo = page.getByRole("alertdialog", { name: "¿Cerrar todos tus accesos?" });
  await expect(
    todo.getByText("Se cierran tus equipos y se apaga tu PIN. Avisamos a la jefatura."),
  ).toBeVisible();
  await todo.getByRole("button", { name: "Cerrar todo" }).click();
  await expect(page).toHaveURL(/\/entrada$/);
  expect(sesionesDe(residente).every((x) => x.split(":")[2] === "false")).toBe(true);
  expect(
    psql(`select apagado_en is not null from privado.pines where personal_id = '${residente}'`),
  ).toBe("t");
  await pc.page.goto("/hoy");
  await expect(pc.page).not.toHaveURL(/\/hoy$/);

  await android.contexto.close();
  await pc.contexto.close();
});

test("huella o cara en este equipo: activarla, cambiar el PIN con ella y quitarla", async ({
  page,
  context,
}) => {
  const s = await sembrarServicio();
  const hospital = sembrarHospital(s.servicioId);
  const medico = await idDe(s.servicioId, s.medico);
  darPin(medico, PIN_DE_PRUEBA);
  await autenticadorVirtual(context, page);
  await page.goto(`${LOCAL}/h/${hospital}`);
  await elegirNombre(page, s.medico, "medi");
  await escribirPin(page, PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Ahora no" }).click();
  await expect(page).toHaveURL(/\/hoy$/);

  await page.goto(`${LOCAL}/mi-acceso`);
  const huella = page.getByRole("switch", { name: "Huella o cara en este equipo" });
  await expect(huella).not.toBeChecked();
  await huella.click({ force: true });
  await expect(huella).toBeChecked();
  await page.reload();
  await expect(huella).toBeChecked();

  // Con huella aquí, «Cambiar mi PIN» la pide primero.
  await page.getByRole("button", { name: "Cambiar mi PIN" }).click();
  await expect(page.getByText("Primero confirma con tu huella o cara.")).toBeVisible();
  await expect(
    page.getByText("¿Sin huella en este equipo? Te pediremos tu PIN actual."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirmar con huella o cara" }).click();
  await expect(page.getByRole("heading", { name: "PIN nuevo" })).toBeVisible();
  await expect(page.getByText("6 números. El anterior deja de servir.")).toBeVisible();
  await crearPin(page, "472951");
  await expect(page.getByText("PIN cambiado.")).toBeVisible();

  await huella.click({ force: true });
  await expect(huella).not.toBeChecked();
  expect(
    psql(`select count(*) from privado.credenciales_webauthn
           where personal_id = '${medico}' and revocada_en is null`),
  ).toBe("0");
});
