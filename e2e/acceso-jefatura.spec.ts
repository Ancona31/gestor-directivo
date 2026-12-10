import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import sharp from "sharp";
import {
  abrirHospital,
  elegirNombre,
  equipoNuevo,
  escribirPin,
  sembrarHospital,
} from "./apoyo/entrada";
import {
  clienteDePruebas,
  darPin,
  exigirSegundoFactor,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  PIN_DE_PRUEBA,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// Jefatura › Accesos (tanda 3 I de Acceso; docs/especificacion/acceso.md §3, §4.5, §6.4 y §7;
// maqueta J, K y F): agregar personas → hoja de códigos → la persona entra con su código; código
// de 10 minutos con la huella del jefe (autenticador virtual); anular; cerrar sus equipos; quitar su
// foto; y otra unidad no ve nada. Datos ficticios; la foto es una imagen generada (nunca una
// persona real).
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1440, height: 900 } });

// WebAuthn no acepta una IP como rpID: las pruebas con passkey van por http://localhost.
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;
const CODIGO_HOJA = /^[ACDEFGHJKMNPQRTUVWXY34679]{4}-[ACDEFGHJKMNPQRTUVWXY34679]{4}$/;

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

async function entrarJefe(page: Page, j: Jefatura, origen = "") {
  await page.goto(`${origen}/entrar`);
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
}

async function abrirAccesos(page: Page, origen = "") {
  await page.goto(`${origen}/jefatura/accesos`);
  await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
}

/** «⋯» del renglón de esa persona y la acción. */
async function accion(page: Page, nombre: string, etiqueta: string) {
  await page.getByRole("button", { name: `Acciones para ${nombre}` }).click();
  await page.getByRole("menuitem", { name: etiqueta }).click();
}

function vigentes(personaId: string): string {
  return psql(`select coalesce(string_agg(tipo, ',' order by tipo), '') from privado.codigos_acceso
                where personal_id = '${personaId}' and usado_en is null and anulado_en is null
                  and vence_en > now()`);
}

/** Teléfono de la persona: nombre + PIN en la dirección del hospital, hasta su pantalla. */
async function entrarConPin(context: BrowserContext, hospital: string, nombre: string) {
  const page = await context.newPage();
  await abrirHospital(page, hospital);
  await elegirNombre(page, nombre, nombre.split(" ")[0].slice(0, 5));
  await escribirPin(page, PIN_DE_PRUEBA);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  return page;
}

/** Foto de perfil vigente generada (degradado de colores, sin cara) para esa persona. */
async function sembrarFoto(servicioId: string, personaId: string) {
  const [unidad] = psql(`select unidad_id from public.servicios where id = '${servicioId}'`).split(
    "\n",
  );
  const ruta = `${unidad}/${servicioId}/${personaId}/${randomUUID()}.webp`;
  const imagen = await sharp({
    create: { width: 256, height: 256, channels: 3, background: { r: 80, g: 140, b: 220 } },
  })
    .composite([
      {
        input: Buffer.from(
          '<svg width="256" height="256"><circle cx="128" cy="110" r="56" fill="#f3cfb0"/><rect y="180" width="256" height="76" fill="#2f6db5"/></svg>',
        ),
      },
    ])
    .webp()
    .toBuffer();
  const { error } = await clienteDePruebas()
    .storage.from("perfiles")
    .upload(ruta, imagen, { contentType: "image/webp", upsert: true });
  if (error) throw new Error(`foto: ${error.message}`);
  psql(`insert into public.fotos_perfil (unidad_id, servicio_id, personal_id, ruta, bytes,
                                         creado_por_sesion, confirmada_en)
        values ('${unidad}', '${servicioId}', '${personaId}', '${ruta}', ${imagen.length},
                gen_random_uuid(), now())`);
}

test("agregar personas: vista previa, hoja de códigos y la persona entra con su código", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const hospital = sembrarHospital(j.servicioId);
  const sufijo = j.jefe.split(" ").at(-1)!;
  const nueva = `Dra. Wendy Recién Llegada ${sufijo}`;
  const otra = `Dr. Alan Nuevo Ingreso ${sufijo}`;
  await entrarJefe(page, j);
  await expect(page).toHaveURL(/\/jefatura$/);
  await abrirAccesos(page);

  await page.locator("[data-agregar-personas]:visible").click();
  const alta = page.getByRole("dialog", { name: "Agregar personas" });
  await alta
    .getByLabel("Nombres, uno por renglón")
    .fill(`${nueva}\n\n  ${otra}  \n${j.residente.toUpperCase()}\n${nueva}`);
  await expect(alta.getByRole("radio", { name: "Residente" })).toBeChecked();
  await alta.getByLabel("Termina el").fill("2099-01-31");
  // Repetidos y vacíos no cuentan; quien ya está, tampoco.
  await alta.getByRole("button", { name: "Vista previa (2)" }).click();

  const previa = page.getByRole("dialog", { name: "Vista previa" });
  await expect(previa.getByText("Ya está en la plantilla; no se agrega")).toBeVisible();
  await expect(previa.getByText("Residente · termina el 31 ene").first()).toBeVisible();
  await expect(
    previa.getByText(/^Se agregarán 2 personas\. Cada una recibe un código de un solo uso/),
  ).toBeVisible();
  await previa.getByRole("button", { name: "Agregar e imprimir hoja de códigos" }).click();

  const hoja = page.getByRole("dialog", { name: "Hoja de códigos" });
  await expect(hoja.locator("[data-tira]")).toHaveCount(2);
  const tira = hoja.locator("[data-tira]", { hasText: nueva });
  await expect(tira.locator("[data-codigo-hoja]")).toHaveText(CODIGO_HOJA);
  const codigo = ((await tira.locator("[data-codigo-hoja]").textContent()) ?? "").trim();
  await expect(tira.getByRole("img", { name: "QR para entrar con este código" })).toBeVisible();
  await expect(tira.getByText(`/h/${hospital}`)).toBeVisible();
  await expect(
    tira.getByText(/^Válido hasta el \d{1,2} [a-z]{3} · sirve una sola vez$/),
  ).toBeVisible();
  // El código en claro no va a la dirección ni al almacenamiento del navegador.
  expect(page.url()).not.toContain(codigo.replace("-", ""));
  const guardado = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
  );
  expect(guardado).not.toContain(codigo);
  expect(guardado).not.toContain(codigo.replace("-", ""));
  await hoja.getByRole("button", { name: "Listo" }).click();
  await expect(hoja).toBeHidden();

  // En la lista: las dos nuevas, a las que les falta crear su PIN y con su código vigente.
  const renglon = page.locator("li[data-persona]", { hasText: nueva });
  await expect(renglon.getByText("Falta crear PIN")).toBeVisible();
  await expect(renglon.getByText(/^Código hasta el /)).toBeVisible();
  const persona = await idDe(j.servicioId, nueva);
  expect(psql(`select fin_rotacion from public.residentes where personal_id = '${persona}'`)).toBe(
    "2099-01-31",
  );

  // La persona, en su teléfono: «Tengo un código» → «Hola» → crear su PIN.
  const tel = await equipoNuevo(browser);
  await abrirHospital(tel.page, hospital);
  await tel.page.getByRole("button", { name: "Tengo un código" }).click();
  await tel.page.getByLabel("Código de tu hoja").fill(codigo);
  await tel.page.getByRole("button", { name: "Continuar" }).click();
  await expect(tel.page.getByRole("heading", { name: `Hola, ${nueva}` })).toBeVisible();
  await tel.page.getByRole("button", { name: "Sí, soy yo" }).click();
  await expect(tel.page).toHaveURL(/\/bienvenida$/);
  expect(vigentes(persona)).toBe("");
  await tel.contexto.close();

  // «Reimprimir su código» a la otra: código nuevo a la hoja pendiente; el anterior deja de servir.
  const antes = psql(`select id from privado.codigos_acceso where personal_id =
                        '${await idDe(j.servicioId, otra)}' and anulado_en is null`);
  await accion(page, otra, "Reimprimir su código");
  await expect(page.getByText("Agregado a la hoja de códigos para imprimir.")).toBeVisible();
  await page.getByRole("button", { name: "Ver hoja" }).click();
  await expect(hoja.locator("[data-tira]")).toHaveCount(1);
  await expect(hoja.locator("[data-tira]", { hasText: otra })).toBeVisible();
  expect(
    psql(`select anulado_en is not null from privado.codigos_acceso where id = '${antes}'`),
  ).toBe("t");
});

test("código de PIN con la huella del jefe; la persona crea un PIN nuevo; y anular", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const j = await sembrarJefatura();
  const hospital = sembrarHospital(j.servicioId);
  const residente = await idDe(j.servicioId, j.residente);
  darPin(residente, PIN_DE_PRUEBA);
  exigirSegundoFactor(await idDe(j.servicioId, j.jefe));

  const contexto = await browser.newContext({
    baseURL: LOCAL,
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await contexto.newPage();
  const cdp = await contexto.newCDPSession(page);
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
  await entrarJefe(page, j, LOCAL);
  await expect(page).toHaveURL(/\/entrar\/segundo-factor/);
  await page.getByRole("button", { name: "Registrar huella o cara" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await abrirAccesos(page, LOCAL);

  await accion(page, j.residente, "Dar código para crear PIN nuevo");
  const ficha = page.getByRole("dialog", { name: j.residente });
  await expect(ficha.getByRole("heading", { name: /^¿Dar un código a / })).toBeVisible();
  await expect(ficha.getByText("10 minutos, una vez")).toBeVisible();
  await ficha.getByRole("button", { name: "Confirmar con huella o cara" }).click();
  const caja = ficha.locator("[data-codigo-pin]");
  await expect(caja).toHaveText(/^[ACDEFGHJKMNPQRTUVWXY34679]{3} [ACDEFGHJKMNPQRTUVWXY34679]{3}$/);
  const codigo = ((await caja.textContent()) ?? "").replace(/\s/g, "");
  await expect(ficha.getByText(/^Vence en (10:00|9:5\d)$/)).toBeVisible();
  expect(vigentes(residente)).toBe("pin");
  expect(
    psql(`select count(*) from public.eventos_acceso where personal_id = '${residente}'
            and tipo = 'codigo_pin_dado'`),
  ).toBe("1");
  await ficha.getByRole("button", { name: "Listo" }).click();

  // La persona, sin su teléfono: «Olvidé mi PIN» › «Ya tengo el código» → PIN nuevo.
  const tel = await equipoNuevo(browser);
  await abrirHospital(tel.page, hospital);
  await tel.page.getByRole("button", { name: "Olvidé mi PIN" }).click();
  await tel.page.getByRole("button", { name: "Ya tengo el código" }).click();
  await tel.page.getByLabel("Código de 6 caracteres").fill(codigo);
  await expect(tel.page.getByRole("heading", { name: `Hola, ${j.residente}` })).toBeVisible();
  await escribirPin(tel.page, "135792");
  await expect(tel.page.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
  await escribirPin(tel.page, "135792");
  await expect(
    tel.page.getByText("Ya puedes entrar con tu PIN nuevo. Este teléfono queda recordado."),
  ).toBeVisible();
  await tel.contexto.close();

  // Otro código y «Anular este código»: deja de servir.
  await page.reload();
  await accion(page, j.residente, "Dar código para crear PIN nuevo");
  await ficha.getByRole("button", { name: "Confirmar con huella o cara" }).click();
  await expect(caja).toBeVisible();
  await ficha.getByRole("button", { name: "Anular este código" }).click();
  await expect(page.getByText("Código anulado. Ya no sirve.")).toBeVisible();
  expect(vigentes(residente)).toBe("");
  await contexto.close();
});

test("cerrar sus equipos, quitar su foto y la ficha con sus equipos y su registro", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const hospital = sembrarHospital(j.servicioId);
  const residente = await idDe(j.servicioId, j.residente);
  darPin(residente, PIN_DE_PRUEBA);
  await sembrarFoto(j.servicioId, residente);

  // Su teléfono, recordado.
  const tel = await equipoNuevo(browser);
  const suyo = await entrarConPin(tel.contexto, hospital, j.residente);

  await entrarJefe(page, j);
  await expect(page).toHaveURL(/\/jefatura$/);
  await abrirAccesos(page);
  const renglon = page.locator("li[data-persona]", { hasText: j.residente });
  await expect(renglon.getByText("Activo")).toBeVisible();
  await expect(renglon.locator('[data-avatar="foto"] img')).toHaveAttribute(
    "src",
    /\/storage\/v1\/object\/sign\/perfiles\//,
  );
  await expect(renglon.getByText(/^Hoy \d{2}:\d{2}$/)).toBeVisible();

  // Ficha: sus equipos y su registro.
  await renglon.getByRole("button", { name: j.residente, exact: true }).click();
  const ficha = page.getByRole("dialog", { name: j.residente });
  await expect(ficha.getByText("1 equipo recordado")).toBeVisible();
  await expect(ficha.getByRole("heading", { name: "Sus equipos" })).toBeVisible();
  await expect(ficha.getByText("Entró desde un equipo nuevo").first()).toBeVisible();
  await page.keyboard.press("Escape");

  // Cerrar sus equipos: su teléfono queda fuera; su PIN sigue.
  await accion(page, j.residente, "Cerrar sus equipos");
  await expect(page.getByText("Sus equipos se cerraron. Su PIN sigue sirviendo.")).toBeVisible();
  expect(
    psql(`select count(*) from public.sesiones_dispositivo where personal_declarado_id = '${residente}'
            and nombre_fijo and revocada_en is null`),
  ).toBe("0");
  await suyo.goto("/hoy");
  await expect(suyo).not.toHaveURL(/\/hoy$/);
  await tel.contexto.close();

  // Quitar su foto (confirmación de la maqueta).
  await accion(page, j.residente, "Quitar foto");
  await expect(page.getByRole("alertdialog", { name: "¿Quitar la foto?" })).toBeVisible();
  await expect(
    page.getByText(
      `Se quitará la foto de ${j.residente}. Si es residente, tendrá que subir otra al volver a entrar.`,
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Quitar", exact: true }).click();
  await expect(page.getByText("Foto quitada.")).toBeVisible();
  await expect(renglon.locator('[data-avatar="iniciales"]')).toBeVisible();
  await expect(renglon.getByText("Falta su foto")).toBeVisible();
  expect(
    psql(`select motivo_retiro from public.fotos_perfil where personal_id = '${residente}'`),
  ).toBe("quitada_por_jefatura");
});

test("otra unidad no ve a nadie de este servicio ni abre su ficha", async ({ page }) => {
  const a = await sembrarJefatura();
  const b = await sembrarJefatura();
  sembrarHospital(a.servicioId);
  const deA = await idDe(a.servicioId, a.residente);
  await entrarJefe(page, b);
  await expect(page).toHaveURL(/\/jefatura$/);
  await page.goto(`/jefatura/accesos?persona=${deA}`);
  await expect(page.getByRole("heading", { level: 1, name: "Accesos" })).toBeVisible();
  await expect(page.locator("li[data-persona]", { hasText: b.residente })).toBeVisible();
  await expect(page.getByText(a.residente)).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: a.residente })).toHaveCount(0);
  await expect(page.locator(`li[data-persona="${deA}"]`)).toHaveCount(0);
  // Sin dirección fija en su hospital: la de A no se le muestra.
  await expect(page.getByText(/\/h\/hgz-e2e-/)).toHaveCount(0);
});
