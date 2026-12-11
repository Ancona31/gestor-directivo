import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  compartirCodigoDe,
  esperarResultado,
  llenarPersonas,
  simularMenuDeCompartir,
  textosCompartidos,
} from "./apoyo/agregar-personas";
import { sembrarHospital } from "./apoyo/entrada";
import {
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

// Códigos por Telegram en Jefatura › Accesos y la colegiada (maqueta acceso-telegram.html,
// secciones 1, 3, 4A, 5 y 6). El proveedor de Telegram es el simulador de las pruebas
// (TELEGRAM_GATEWAY_SIMULADO=1 en playwright.config.ts): nunca se llama a Telegram. Responde por
// los dos últimos números del teléfono: …91 sin Telegram, …92 no responde la primera vez, …93 sin
// saldo, …94 enviado sin confirmar (luego entregado); otro, entregado. Teléfonos 999 555 01xx y
// nombres ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ viewport: { width: 1440, height: 900 } });

// WebAuthn no acepta una IP como rpID: lo que usa huella o cara va por http://localhost.
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;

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

/** El jefe con su huella (autenticador virtual), por http://localhost. */
async function entrarJefeConHuella(navegador: Browser, j: Jefatura) {
  exigirSegundoFactor(await idDe(j.servicioId, j.jefe));
  const contexto = await navegador.newContext({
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
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/entrar\/segundo-factor/);
  await page.getByRole("button", { name: "Registrar huella o cara" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  return { contexto, page };
}

async function accion(page: Page, nombre: string, etiqueta: string | RegExp) {
  await page.getByRole("button", { name: `Acciones para ${nombre}` }).click();
  await page.getByRole("menuitem", { name: etiqueta }).click();
}

function ponerTelefono(personaId: string, telefono: string) {
  psql(`insert into privado.telefonos_personal (personal_id, unidad_id, servicio_id, telefono, actualizado_por)
        select p.id, p.unidad_id, p.servicio_id, '${telefono}',
               (select j.id from public.personal j where j.servicio_id = p.servicio_id and j.tipo = 'jefe' limit 1)
          from public.personal p where p.id = '${personaId}'`);
}

function envios(personaId: string): string {
  return psql(`select coalesce(string_agg(canal || ':' || estado, ',' order by creado_en), '')
                 from public.envios_codigo where personal_id = '${personaId}'`);
}

test("agregar con teléfonos: revisión al escribir, envío con resultados mixtos, reintento, compartir y la lista", async ({
  page,
}) => {
  const j = await sembrarJefatura();
  const hospital = sembrarHospital(j.servicioId);
  const s = randomBytes(2).toString("hex");
  const p = {
    ana: `Dra. Ana Entregada ${s}`,
    beto: `Dr. Beto Sin Telegram ${s}`,
    ciro: `Dr. Ciro Reintento ${s}`,
    dora: `Dra. Dora Pendiente ${s}`,
    eva: `Dra. Eva Sin Teléfono ${s}`,
  };
  await simularMenuDeCompartir(page);
  await entrarJefe(page, j);
  await page.goto("/jefatura/accesos");
  await page.locator("[data-agregar-personas]:visible").click();
  const alta = page.getByRole("dialog", { name: "Agregar personas" });
  await alta.getByRole("button", { name: "Médico de base" }).click();
  await expect(alta.getByLabel("Termina el")).toHaveCount(0);

  // Revisión al escribir: un número de más, uno de menos y un repetido no dejan avanzar.
  await llenarPersonas(alta, [
    { nombre: p.ana, telefono: "9995550101" },
    { nombre: p.beto, telefono: "999 555 01911" },
    { nombre: p.ciro, telefono: "999555019" },
    { nombre: p.dora, telefono: "9995550101" },
    { nombre: p.eva },
  ]);
  const renglones = alta.locator("[data-renglon-persona]");
  await expect(renglones.nth(1).getByText("Sobra 1 número.")).toBeVisible();
  await expect(renglones.nth(2).getByText("Falta 1 número.")).toBeVisible();
  await expect(renglones.nth(0).getByText(`Mismo teléfono que ${p.dora}.`)).toBeVisible();
  await expect(renglones.nth(3).getByText(`Mismo teléfono que ${p.ana}.`)).toBeVisible();
  await expect(
    renglones.nth(4).getByText("Sin teléfono: le compartes el código tú."),
  ).toBeVisible();
  await expect(alta.getByText("Corrige 4 renglones para continuar.")).toBeVisible();
  await expect(alta.getByRole("button", { name: "Vista previa (5)" })).toBeDisabled();
  // El teléfono se escribe con su formato (999 555 0101).
  await expect(renglones.nth(0).getByLabel(/^Teléfono de /)).toHaveValue("999 555 0101");
  await renglones
    .nth(1)
    .getByLabel(/^Teléfono de /)
    .fill("9995550191");
  await renglones
    .nth(2)
    .getByLabel(/^Teléfono de /)
    .fill("9995550192");
  await renglones
    .nth(3)
    .getByLabel(/^Teléfono de /)
    .fill("9995550194");
  await expect(renglones.nth(0).getByText("10 números ✓")).toBeVisible();
  await expect(alta.getByText(/^Corrige /)).toHaveCount(0);
  // «×» quita un renglón y vuelve a ponerse.
  await alta.getByRole("button", { name: "Agregar otra persona" }).click();
  await expect(renglones).toHaveCount(6);
  await alta.getByRole("button", { name: "Quitar a esta persona" }).click();
  await expect(renglones).toHaveCount(5);
  await alta.getByRole("button", { name: "Vista previa (5)" }).click();

  const previa = page.getByRole("dialog", { name: "Revisa antes de enviar" });
  await expect(previa.getByText("+52 999 555 0101")).toBeVisible();
  await expect(previa.getByText("Sin teléfono · se comparte a mano")).toBeVisible();
  await expect(
    previa.getByText(
      "5 médicos de base. A 4 se les enviará su código por Telegram; a 1 se lo compartes tú o imprimes su hoja.",
    ),
  ).toBeVisible();
  await previa.getByRole("button", { name: "Agregar y enviar códigos" }).click();

  // Resultado: entregados y los que faltan, con su motivo.
  const resultado = await esperarResultado(page, "5 personas agregadas");
  const entregados = resultado.getByRole("region", { name: "Entregados" });
  const faltan = resultado.getByRole("region", { name: "Faltan por entregar" });
  await expect(entregados.getByText(p.ana)).toBeVisible();
  await expect(entregados.getByText(/^Por Telegram ·\s\d{2}:\d{2}$/).first()).toBeVisible();
  await expect(faltan.locator("li", { hasText: p.beto })).toContainText(
    "Ese número no tiene Telegram",
  );
  await expect(faltan.locator("li", { hasText: p.ciro })).toContainText("999 555 0192");
  await expect(faltan.locator("li", { hasText: p.eva })).toContainText("Sin teléfono");
  await expect(
    resultado.getByText(
      "Telegram no respondió. Intenta de nuevo en unos minutos o compártelos tú.",
    ),
  ).toBeVisible();
  await expect(resultado.getByRole("button", { name: "Imprimir hoja (4)" })).toBeVisible();
  // El «pendiente» se confirma solo (sondeo corto) y el reintento entrega el que falló.
  await expect(entregados.getByText(p.dora)).toBeVisible({ timeout: 20_000 });
  await resultado.getByRole("button", { name: "Intentar de nuevo por Telegram" }).click();
  await expect(entregados.getByText(p.ciro)).toBeVisible();
  await expect(resultado.getByText(/^Telegram no respondió/)).toHaveCount(0);
  await expect(resultado.getByRole("button", { name: "Imprimir hoja (2)" })).toBeVisible();

  // Compartir a mano: el menú del teléfono con el mensaje completo; al volver, «¿Le enviaste…?».
  await compartirCodigoDe(page, resultado, p.eva);
  await expect(
    resultado.getByRole("heading", { name: /^¿Le enviaste su código a Dra\. Eva Sin/ }),
  ).toBeVisible();
  const [mensaje] = await textosCompartidos(page);
  expect(mensaje).toMatch(/^Hola, Dra\. Eva\. Para entrar a Argus de /);
  expect(mensaje).toContain(`/h/${hospital}`);
  expect(mensaje).toContain("2. Toca «Tengo un código» y escribe tu nombre");
  expect(mensaje).toMatch(/3\. Tu código: \d{4}\n/);
  await resultado.getByRole("button", { name: "Sí, ya lo envié" }).click();
  await expect(entregados.locator("li", { hasText: p.eva })).toContainText(
    /Lo compartiste tú ·\s\d{2}:\d{2}/,
  );
  await expect(resultado.getByRole("button", { name: "Imprimir hoja (1)" })).toBeVisible();

  // La bitácora: nunca el código ni el teléfono completo.
  const id = async (n: string) => idDe(j.servicioId, n);
  expect(envios(await id(p.ana))).toBe("telegram:entregado");
  expect(envios(await id(p.beto))).toBe("telegram:sin_telegram");
  expect(envios(await id(p.ciro))).toBe("telegram:fallo,telegram:entregado");
  expect(envios(await id(p.dora))).toBe("telegram:entregado");
  expect(envios(await id(p.eva))).toBe("compartido:compartido");
  expect(psql(`select count(*) from public.eventos_acceso where detalle like '%9995550%'`)).toBe(
    "0",
  );

  // En la lista, donde iba «Código hasta el…»: cómo va la entrega de su código.
  await resultado.getByRole("button", { name: "Listo" }).last().click();
  const enLista = (n: string, texto: string | RegExp) =>
    page.locator("li[data-persona]", { hasText: n }).getByText(texto).filter({ visible: true });
  await expect(enLista(p.ana, /^Entregado por Telegram ·\s/)).toBeVisible();
  await expect(enLista(p.beto, "Falta entregar su código")).toBeVisible();
  await expect(enLista(p.eva, /^Lo compartiste tú ·\s/)).toBeVisible();
});

test("en computadora: copiar el mensaje; «Mandar otro código de alta» y «Mejor lo comparto yo»", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const j = await sembrarJefatura();
  sembrarHospital(j.servicioId);
  const s = randomBytes(2).toString("hex");
  const gil = `Dr. Gil Copia ${s}`;
  await entrarJefe(page, j);
  await page.goto("/jefatura/accesos");
  await page.locator("[data-agregar-personas]:visible").click();
  const alta = page.getByRole("dialog", { name: "Agregar personas" });
  await llenarPersonas(alta, [{ nombre: gil, telefono: "9995550291" }]);
  await alta.getByRole("button", { name: "Vista previa (1)" }).click();
  await page.getByRole("button", { name: "Agregar y enviar códigos" }).click();
  const resultado = await esperarResultado(page, "1 persona agregada");
  // Sin menú de compartir: «copia el mensaje» (si el mensaje aún se prepara, se vuelve a tocar).
  await expect(async () => {
    await resultado.getByRole("button", { name: `Compartir el código de ${gil}` }).click();
    await expect(
      resultado.getByRole("heading", { name: /^Código para Dr\. Gil Copia/ }),
    ).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await expect(
    resultado.getByText("En computadora no hay menú de compartir: copia el mensaje."),
  ).toBeVisible();
  await resultado.getByRole("button", { name: "Copiar mensaje" }).click();
  await expect(resultado.getByText("Mensaje copiado")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/Tu código: \d{4}\n/);
  await resultado.getByRole("button", { name: "Listo", exact: true }).last().click();
  await resultado.getByRole("button", { name: "Todavía no" }).click();
  await expect(resultado.getByText("Sigue en «Faltan por entregar».")).toBeVisible();
  await expect(resultado.getByRole("region", { name: "Faltan por entregar" })).toContainText(gil);
  await resultado.getByRole("button", { name: "Listo" }).last().click();

  // «Mandar otro código de alta»: por Telegram no le llega (…91); «Mejor lo comparto yo».
  const persona = await idDe(j.servicioId, gil);
  const antes = psql(`select id from privado.codigos_acceso where personal_id = '${persona}'
                        and anulado_en is null`);
  await accion(page, gil, "Mandar otro código de alta");
  const ficha = page.getByRole("dialog", { name: gil });
  await expect(ficha.getByText("Telegram · ···· 0291")).toBeVisible();
  await expect(ficha.getByText("7 días, una vez")).toBeVisible();
  await ficha.getByRole("button", { name: "Mejor lo comparto yo" }).click();
  await expect(ficha.locator("[data-codigo-pin]")).toHaveText(/^\d{4}$/);
  await expect(ficha.getByText("Compártelo tú o díctaselo.")).toBeVisible();
  expect(
    psql(`select anulado_en is not null from privado.codigos_acceso where id = '${antes}'`),
  ).toBe("t");
  await ficha.getByRole("button", { name: "Anular este código" }).click();
  await expect(page.getByText("Código anulado. Ya no sirve.")).toBeVisible();
});

test("PIN olvidado: se manda por Telegram con la huella del jefe, «No le llegó: ver el código» y anular", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  sembrarHospital(j.servicioId);
  const residente = await idDe(j.servicioId, j.residente);
  darPin(residente, PIN_DE_PRUEBA);
  ponerTelefono(residente, "9995550177");
  const { contexto, page } = await entrarJefeConHuella(browser, j);
  await page.goto("/jefatura/accesos");

  // En el menú, el teléfono tapado; en la ficha, la fila de la maqueta 4A.
  await page.getByRole("button", { name: `Acciones para ${j.residente}` }).click();
  await expect(page.getByRole("menuitem", { name: "Teléfono: ···· 0177" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Mandar código para crear PIN nuevo" }).click();
  const ficha = page.getByRole("dialog", { name: j.residente });
  await expect(ficha.getByRole("heading", { name: /^¿Mandar un código a / })).toBeVisible();
  await expect(ficha.getByText("Crear un PIN nuevo")).toBeVisible();
  await expect(ficha.getByText("10 minutos, una vez")).toBeVisible();
  await expect(ficha.getByText("Telegram · ···· 0177")).toBeVisible();
  await ficha.getByRole("button", { name: "Confirmar con huella o cara" }).click();

  await expect(ficha.getByRole("heading", { name: /^Código enviado a / })).toBeVisible();
  await expect(
    ficha.getByText("Por Telegram al ···· 0177. Lo escribe en «Olvidé mi PIN».", { exact: true }),
  ).toBeVisible();
  await expect(ficha.getByText(/^Vence en (10:00|9:5\d)$/)).toBeVisible();
  await expect(ficha.locator("[data-codigo-pin]")).toHaveCount(0);
  expect(envios(residente)).toBe("telegram:entregado");
  expect(
    psql(`select count(*) from public.eventos_acceso where personal_id = '${residente}'
            and tipo = 'codigo_pin_dado'`),
  ).toBe("1");

  await ficha.getByRole("button", { name: "No le llegó: ver el código" }).click();
  await expect(ficha.locator("[data-codigo-pin]")).toHaveText(/^\d{4}$/);
  await expect(ficha.getByRole("button", { name: "Compartir" })).toBeVisible();
  await ficha.getByRole("button", { name: "Anular este código" }).click();
  await expect(page.getByText("Código anulado. Ya no sirve.")).toBeVisible();
  expect(
    psql(`select count(*) from privado.codigos_acceso where personal_id = '${residente}'
            and usado_en is null and anulado_en is null`),
  ).toBe("0");

  // La ficha: «Mandar código…» con «Por Telegram al ···· 0177» y el teléfono completo.
  await page
    .locator("li[data-persona]", { hasText: j.residente })
    .getByRole("button", {
      name: j.residente,
      exact: true,
    })
    .click();
  await expect(ficha.getByText("Por Telegram al ···· 0177")).toBeVisible();
  await expect(ficha.getByText("999 555 0177")).toBeVisible();
  await contexto.close();
});

test("cambiar y quitar el teléfono desde la ficha", async ({ page }) => {
  const j = await sembrarJefatura();
  sembrarHospital(j.servicioId);
  const residente = await idDe(j.servicioId, j.residente);
  await entrarJefe(page, j);
  await page.goto("/jefatura/accesos");
  await accion(page, j.residente, "Agregar teléfono");
  const ficha = page.getByRole("dialog", { name: j.residente });
  await expect(ficha.getByRole("heading", { name: /^Teléfono de / })).toBeVisible();
  const casilla = ficha.getByLabel("Número de 10 dígitos");
  await casilla.fill("99955501");
  await expect(ficha.getByText("Faltan 2 números.")).toBeVisible();
  await expect(ficha.getByRole("button", { name: "Guardar" })).toBeDisabled();
  await casilla.fill("9995550156");
  await expect(casilla).toHaveValue("999 555 0156");
  await expect(ficha.getByText("10 números ✓")).toBeVisible();
  await ficha.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("Teléfono guardado.")).toBeVisible();
  expect(
    psql(`select telefono from privado.telefonos_personal where personal_id = '${residente}'`),
  ).toBe("9995550156");

  // Tapado en el menú; completo al abrirlo.
  await page.keyboard.press("Escape");
  await accion(page, j.residente, "Teléfono: ···· 0156");
  await expect(ficha.getByLabel("Número de 10 dígitos")).toHaveValue("999 555 0156");
  await ficha.getByRole("button", { name: "Quitar teléfono" }).click();
  await expect(page.getByText("Teléfono quitado.")).toBeVisible();
  expect(
    psql(`select count(*) from privado.telefonos_personal where personal_id = '${residente}'`),
  ).toBe("0");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: `Acciones para ${j.residente}` }).click();
  await expect(page.getByRole("menuitem", { name: "Agregar teléfono" })).toBeVisible();
});

test("colegiada: el moderador agrega con teléfonos y envía igual que la jefatura", async ({
  browser,
}) => {
  const j = await sembrarJefatura();
  sembrarHospital(j.servicioId);
  const s = randomBytes(2).toString("hex");
  const vic = `Dr. Víctor Telegram ${s}`;
  const zoe = `Enf. Zoe Sin Telegram ${s}`;
  const { contexto, page } = await entrarJefeConHuella(browser, j);
  await page.goto("/colegiada");
  await page.getByRole("button", { name: "Estrenar la colegiada" }).click();
  await page.getByRole("button", { name: "Agregar personas" }).first().click();
  const alta = page.getByRole("dialog", { name: "Agregar personas" });
  await llenarPersonas(alta, [
    { nombre: vic, telefono: "9995550141" },
    { nombre: zoe, telefono: "9995550391" },
  ]);
  await alta.getByRole("button", { name: "Asistente" }).click();
  await alta.getByLabel("Servicio de origen (opcional)").fill("Anestesiología");
  await alta.getByRole("button", { name: "Vista previa (2)" }).click();
  await expect(
    page.getByText("2 asistentes · Anestesiología. A las 2 se les enviará su código por Telegram."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Agregar y enviar códigos" }).click();
  const resultado = await esperarResultado(page, "2 personas agregadas");
  await expect(
    resultado.getByText("1 código entregado por Telegram. 1 falta por entregar."),
  ).toBeVisible();
  await expect(
    resultado.getByRole("region", { name: "Faltan por entregar" }).locator("li", { hasText: zoe }),
  ).toContainText("Ese número no tiene Telegram");
  await resultado.getByRole("button", { name: "Listo" }).last().click();

  const renglonDe = (n: string) => page.getByRole("listitem").filter({ hasText: n });
  await expect(renglonDe(vic).getByText(/^Entregado por Telegram ·\s/)).toBeVisible();
  await expect(renglonDe(zoe).getByText("Falta entregar su código")).toBeVisible();
  await expect(renglonDe(vic).getByText("Asistente · Colegiada · Anestesiología")).toBeVisible();
  // El «⋯» del moderador: mandar otro código de alta y su teléfono, tapado.
  await page.getByRole("button", { name: `Acciones para ${zoe}` }).click();
  await expect(page.getByRole("menuitem", { name: "Mandar otro código de alta" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Teléfono: ···· 0391" })).toBeVisible();
  await contexto.close();
});
