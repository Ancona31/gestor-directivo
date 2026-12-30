import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import type { Database } from "../src/tipos/bd";
import {
  avisosDelJefe,
  crearEnlacePersona,
  crearEnlacePiso,
  crearInstalacionCuenta,
  dispositivoDe,
  exigirSegundoFactor,
  nombrarSuplenteHoy,
  darPin,
  envejecerSesion,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  sembrarJefatura,
  sembrarServicio,
  sesionDeCookies,
  sesionesDe,
  type Jefatura,
  clienteDePruebas,
  psql,
} from "./apoyo/supabase";
import { elegirEnElPiso, ponerPin } from "./apoyo/piso";

// Seguridad del acceso (0080–0083): passkeys con el autenticador virtual de Chromium (CDP
// WebAuthn), bloqueo que vale en el servidor, máximo de dispositivos, computadora del piso con
// nombre + PIN, y cuenta del jefe (instalación de un solo uso + segundo factor). Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1440, height: 900 } });

// WebAuthn no acepta una IP como rpID: las pruebas con passkey van por http://localhost.
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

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

/** Cliente con la sesión del navegador (clave pública + token): lo que la RLS ve de él. */
async function comoElNavegador(context: BrowserContext) {
  const sesion = sesionDeCookies(await context.cookies());
  if (!sesion) throw new Error("El navegador no tiene sesión");
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${sesion.access_token}` } },
    },
  );
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

/**
 * Transición (0808): el enlace de alguien sin PIN de 6 avisa que los enlaces se apagan y ofrece
 * crear el PIN; «Después» deja entrar esta vez y sigue a /proteger (huella o PIN del teléfono).
 */
async function despuesDelAviso(page: Page) {
  await expect(page).toHaveURL(/\/bienvenida$/);
  await page.getByRole("button", { name: "Después" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
}

test("passkey: se registra al dar de alta el teléfono y desbloquea; bloqueado no lee nada", async ({
  page,
  context,
}) => {
  const { servicioId, residente } = await sembrarServicio();
  const token = await crearEnlacePersona(servicioId, residente, { pin: null });
  await autenticadorVirtual(context, page);

  await page.goto(`${LOCAL}/e/${token}`);
  await despuesDelAviso(page);
  await expect(page).toHaveURL(/\/proteger$/);
  await expect(page.getByRole("heading", { name: "Protege tu teléfono" })).toBeVisible();
  await page.getByRole("button", { name: "Usar huella o cara" }).click();
  await expect(
    page.getByRole("heading", { name: "¿Usarás la computadora del piso?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ahora no" }).click();
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  // La página termina de cargar (su lectura y el aviso de actividad tocan la sesión) antes de
  // envejecerla: si llegan después, la renuevan y "bloqueado" vuelve a leer (falla intermitente).
  await page.waitForLoadState("networkidle");

  const navegador = await comoElNavegador(context);
  const antes = await navegador.from("personal_lista").select("id");
  expect(antes.data?.length).toBeGreaterThan(0);

  // 16 minutos sin uso: la base deja de reconocer la sesión (no es solo una cortina).
  const [sesion] = await sesionesDe(servicioId);
  envejecerSesion(sesion.id, 16);
  const bloqueado = await navegador.from("personal_lista").select("id");
  expect(bloqueado.data ?? []).toHaveLength(0);
  const escritura = await navegador
    .schema("app")
    .rpc("fn_definir_pin", { prehash: "0".repeat(64) });
  expect(escritura.error).not.toBeNull();

  await page.goto(`${LOCAL}/hoy`);
  await expect(page).toHaveURL(/\/desbloquear\?siguiente=%2Fhoy$/);
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  const despues = await navegador.from("personal_lista").select("id");
  expect(despues.data?.length).toBeGreaterThan(0);
});

test("enlace reabierto en el mismo teléfono: la pantalla vieja de Desbloquear no dice «no tiene huella», lleva a lo de la sesión nueva", async ({
  page,
  context,
}) => {
  // Prueba de Ángel en staging: «Este dispositivo no tiene huella registrada» en un teléfono
  // donde sí la había registrado. La passkey es de la sesión que creó el enlace; al reabrirlo
  // (otra pestaña, el mensaje otra vez) empieza una sesión nueva sin passkey.
  const { servicioId, residente } = await sembrarServicio();
  const token = await crearEnlacePersona(servicioId, residente, { pin: null });
  await autenticadorVirtual(context, page);
  await page.goto(`${LOCAL}/e/${token}`);
  await despuesDelAviso(page);
  await page.getByRole("button", { name: "Usar huella o cara" }).click();
  await page.getByRole("button", { name: "Ahora no" }).click();
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  // El toque anterior manda un latido de actividad (POST /api/actividad); si llega después de
  // envejecer la sesión, la rejuvenece. Se espera a que la red quede quieta.
  await page.waitForLoadState("networkidle");
  const [vieja] = await sesionesDe(servicioId);
  envejecerSesion(vieja.id, 16);
  await page.goto(`${LOCAL}/hoy`);
  await expect(page).toHaveURL(/\/desbloquear/);
  await expect(page.getByRole("button", { name: "Desbloquear" })).toBeVisible();

  // Otra pestaña del mismo teléfono abre el enlace otra vez: sesión nueva, sin huella.
  const otra = await context.newPage();
  await otra.goto(`${LOCAL}/e/${token}`);
  await despuesDelAviso(otra);
  await expect(otra).toHaveURL(/\/proteger$/);

  // La pestaña vieja: tocar Desbloquear ya no se queda en «no tiene huella registrada».
  await page.getByRole("button", { name: "Desbloquear" }).click();
  await expect(page).toHaveURL(/\/proteger$/, { timeout: 15_000 });
  await expect(page.getByText("no tiene huella registrada")).toHaveCount(0);
});

test("sin passkey: PIN de respaldo para desbloquear el teléfono", async ({ page }) => {
  const { servicioId, residente } = await sembrarServicio();
  const token = await crearEnlacePersona(servicioId, residente, { pin: null });
  // Sin autenticador virtual el navegador no ofrece passkey de plataforma.
  await page.goto(`/e/${token}`);
  await despuesDelAviso(page);
  await expect(page).toHaveURL(/\/proteger$/);
  await page.getByRole("button", { name: /Crear mi PIN|Prefiero un PIN/ }).click();
  await page.getByLabel("PIN nuevo").fill("482615");
  await page.getByLabel("Escríbelo otra vez").fill("482615");
  await page.getByRole("button", { name: "Guardar PIN" }).click();
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);

  // El toque anterior manda un latido de actividad (POST /api/actividad); si llega después de
  // envejecer la sesión, la rejuvenece. Se espera a que la red quede quieta.
  await page.waitForLoadState("networkidle");
  const [sesion] = await sesionesDe(servicioId);
  envejecerSesion(sesion.id, 16);
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/desbloquear/);
  // El PIN de 6 se envía solo al sexto número (0802).
  await page.getByLabel("Tu PIN").fill("000000");
  await expect(page.getByText("PIN incorrecto.")).toBeVisible();
  await page.getByLabel("Tu PIN").fill("482615");
  await expect(page).toHaveURL(/\/hoy$/);

  // "Mi acceso": en escritorio, el bloque de usuario de la barra lateral; en teléfono, el encabezado.
  await page.getByRole("link", { name: `${residente}: Mi acceso` }).click();
  await expect(page).toHaveURL(/\/mi-acceso$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/hoy");
  await page.getByRole("link", { name: "Mi acceso", exact: true }).click();
  await expect(page).toHaveURL(/\/mi-acceso$/);
  await expect(page.getByRole("button", { name: "Cambiar mi PIN" })).toBeVisible();
});

test("máximo 2 dispositivos: el enlace se apaga, el jefe recibe aviso y la persona puede cerrar el nuevo", async ({
  page,
  browser,
}) => {
  const { servicioId, residente } = await sembrarServicio();
  const token = await crearEnlacePersona(servicioId, residente);

  await page.goto(`/e/${token}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);

  const otro = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const segundo = await otro.newPage();
  await segundo.goto(`/e/${token}`);
  await expect(segundo).toHaveURL(/\/(hoy|inicio)$/);

  const avisos = avisosDelJefe(servicioId).filter((a) => a.tipo === "dispositivo_nuevo");
  expect(avisos).toHaveLength(2);
  expect(avisos[0].titulo).toContain(residente);

  // El primer teléfono ve el aviso del segundo: "¿No fuiste tú?".
  await page.goto("/hoy");
  const alerta = page.getByRole("alertdialog", { name: /dispositivo nuevo con tu enlace/ });
  await expect(alerta).toBeVisible();
  await alerta.getByRole("button", { name: "Cerrar ese dispositivo" }).click();
  await expect(alerta).toBeHidden();
  await expect
    .poll(async () => (await sesionesDe(servicioId)).filter((s) => s.revocada_en).length)
    .toBe(1);
  await segundo.goto("/hoy");
  await expect(segundo).toHaveURL(/\/sin-acceso$/);

  // Llegó al máximo: aunque se cerró uno, el enlace ya no abre hasta que el jefe lo regenere.
  const tercero = await (
    await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } })
  ).newPage();
  await tercero.goto(`/e/${token}`);
  await expect(tercero).toHaveURL(/\/sin-acceso$/);
  await otro.close();
});

test("computadora del piso: se busca el nombre (sin lista completa, sin acentos), respuesta pareja, 5 fallos pausan aunque se reabra el enlace, el jefe quita la pausa y Terminar cierra", async ({
  page,
  browser,
}) => {
  const j = await sembrarJefatura();
  const residenteId = await idDe(j.servicioId, j.residente);
  // Un apellido con acentos y eñe (ficticio): se encuentra escribiéndolo sin ellos.
  const sufijo = j.residente.split(" ").pop()!;
  const nombre = `Dra. Lucía Ensayo Ñúñez ${sufijo}`;
  psql(`update public.personal set nombre_completo = '${nombre}' where id = '${residenteId}'`);
  darPin(residenteId, "135792");
  const token = await crearEnlacePiso(j.servicioId);

  await page.goto(`/e/${token}`);
  await expect(page).toHaveURL(/\/desbloquear/);
  await expect(page.getByRole("heading", { name: "¿Quién eres?" })).toBeVisible();
  // Nunca la lista completa: nada hasta 3 letras.
  await expect(page.getByRole("button", { name: new RegExp(j.medicos[0]) })).toHaveCount(0);
  await page.getByLabel("Escribe tu nombre").fill("nu");
  await expect(page.getByText("Escribe al menos 3 letras de tu nombre o apellido.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Ñúñez/ })).toHaveCount(0);
  // Por apellido, sin acentos ni mayúsculas.
  await page.getByLabel("Escribe tu nombre").fill(`nunez ${sufijo}`);
  await expect(page.getByRole("button", { name: /Ñúñez/ })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(j.medicos[0]) })).toHaveCount(0);
  await page.getByLabel("Escribe tu nombre").fill(`zzz${sufijo}`);
  await expect(page.getByText("Sin coincidencias. Revisa cómo lo escribiste.")).toBeVisible();

  // Sin PIN creado: el mismo mensaje que un PIN mal (nadie averigua quién tiene PIN).
  await elegirEnElPiso(page, j.medicos[0]);
  await ponerPin(page, "135792");
  await expect(page.getByText("Nombre o PIN incorrectos.")).toBeVisible();
  await page.getByRole("button", { name: "No soy yo" }).click();

  await elegirEnElPiso(page, nombre, "ensayo LUCIA");
  for (let i = 0; i < 4; i++) {
    await ponerPin(page, "000111");
    await expect(page.getByText("Nombre o PIN incorrectos.")).toBeVisible();
    await expect(page.getByLabel("Tu PIN")).toHaveValue("");
  }
  await ponerPin(page, "000111");
  await expect(page.getByText(/Demasiados intentos\. Vuelve a intentar en 10 min\./)).toBeVisible();
  await ponerPin(page, "135792");
  await expect(page.getByText(/Demasiados intentos/)).toBeVisible();
  expect(avisosDelJefe(j.servicioId).map((a) => a.tipo)).toContain("pin_bloqueado");

  // Reabrir el enlace del piso (sesión nueva) no reinicia la cuenta: la pausa es de la persona.
  await page.goto(`/e/${token}`);
  await expect(page).toHaveURL(/\/desbloquear/);
  await elegirEnElPiso(page, nombre, "nunez");
  await ponerPin(page, "135792");
  await expect(page.getByText(/Demasiados intentos/)).toBeVisible();
  await expect(page).toHaveURL(/\/desbloquear/);

  // El jefe quita la pausa desde la ficha (inmediato).
  const jefatura = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    viewport: { width: 1440, height: 900 },
  });
  const jefe = await jefatura.newPage();
  await entrarJefe(jefe, j);
  await expect(jefe.getByText(/PIN bloqueado|intentos fallidos/).first()).toBeVisible();
  await jefe.goto(`/jefatura/residentes?persona=${residenteId}`);
  await jefe.getByRole("button", { name: "Desbloquear PIN" }).click();
  await expect(jefe.getByText(`${nombre} ya puede volver a usar su PIN.`).first()).toBeVisible();
  await jefatura.close();

  await ponerPin(page, "135792");
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  // Lo capturado queda a nombre de quien desbloqueó.
  const piso = (await sesionesDe(j.servicioId)).find((s) => !s.revocada_en)!;
  expect(piso.personal_declarado_id).toBe(residenteId);

  // El de la barra: el que flota se quita en cuanto ella sale.
  await page.locator("[data-terminar-en-barra]").click();
  await expect(page).toHaveURL(/\/desbloquear/);
  await expect(page.getByRole("heading", { name: "¿Quién eres?" })).toBeVisible();
  const cerrada = (await sesionesDe(j.servicioId)).find((s) => s.id === piso.id)!;
  expect(cerrada.personal_declarado_id).toBeNull();
});

test("jefe suplente: cuenta por enlace de un solo uso y segundo factor con passkey", async ({
  page,
  context,
  browser,
}) => {
  const j = await sembrarJefatura();
  const medico = j.medicos[1];
  const medicoId = await idDe(j.servicioId, medico);

  // El titular nombra suplente (hoy) y crea el enlace de su cuenta.
  await entrarJefe(page, j);
  await page.goto(`/jefatura/plantilla?persona=${medicoId}`);
  await page.getByRole("button", { name: "Nombrar suplente…" }).click();
  await page.getByRole("button", { name: "Guardar" }).click(); // desde: hoy
  await page.getByRole("button", { name: "Guardar" }).click(); // hasta: hoy
  await expect(page.getByText(new RegExp(`${medico} es jefe suplente`)).first()).toBeVisible();
  await page.getByRole("button", { name: "Crear su cuenta" }).click();
  const caja = page.getByRole("dialog").locator("[data-enlace]");
  await expect(caja).toHaveText(/\/instalar\/[A-Za-z0-9_-]{43}$/);
  const ruta = /\/instalar\/[A-Za-z0-9_-]{43}/.exec((await caja.textContent()) ?? "")![0];
  await context.clearCookies();

  // El suplente abre el enlace en su teléfono (con huella o cara).
  const suyo = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() } });
  const telefono = await suyo.newPage();
  await autenticadorVirtual(suyo, telefono);
  const correo = `suplente-${Date.now()}@ejemplo.test`;
  const contrasena = "Suplente-de-prueba-1";
  await telefono.goto(`${LOCAL}${ruta}`);
  await telefono.getByLabel("Correo").fill(correo);
  await telefono.getByLabel("Contraseña", { exact: true }).fill(contrasena);
  await telefono.getByLabel("Escríbela otra vez").fill(contrasena);
  await telefono.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(telefono).toHaveURL(/\/entrar\/segundo-factor/);
  await telefono.getByRole("button", { name: "Registrar huella o cara" }).click();
  await expect(telefono).toHaveURL(/\/jefatura$/);

  // El enlace era de un solo uso.
  const otraVez = await browser.newPage();
  await otraVez.goto(`${LOCAL}${ruta}`);
  await expect(otraVez.getByText("Este enlace ya no sirve")).toBeVisible();
  await otraVez.close();

  // Al volver a entrar, contraseña sola no basta: pide la huella o cara.
  await suyo.clearCookies();
  await telefono.goto(`${LOCAL}/entrar`);
  await telefono.getByLabel("Correo").fill(correo);
  await telefono.getByLabel("Contraseña").fill(contrasena);
  await telefono.getByRole("button", { name: "Entrar" }).click();
  await expect(telefono).toHaveURL(/\/entrar\/verificar/);
  await telefono.goto(`${LOCAL}/jefatura`);
  await expect(telefono).toHaveURL(/\/entrar\/verificar/);
  await telefono.getByRole("button", { name: "Confirmar con huella o cara" }).click();
  await expect(telefono).toHaveURL(/\/jefatura$/);
  await suyo.close();
});

/**
 * Lo que solo hace el jefe (Jefatura › Servicio y acciones del jefe en la ficha del paciente)
 * con el titular con segundo factor y con el suplente en su periodo. Todo en localhost (passkey).
 */
async function accionesDeJefe(page: Page, servicioId: string, cama: string, paciente: string) {
  const bd = clienteDePruebas();
  await page.goto(`${LOCAL}/jefatura/servicio`);
  await page.getByRole("button", { name: "Agregar camas…" }).click();
  const tarjeta = page.getByRole("dialog", { name: "Agregar camas" });
  await tarjeta.getByLabel("Camas").fill(cama);
  await tarjeta.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect
    .poll(async () =>
      (
        (await bd.from("camas").select("identificador").eq("servicio_id", servicioId)).data ?? []
      ).map((c) => c.identificador),
    )
    .toContain(cama);

  const tratante = async () =>
    (await bd.from("estancias").select("medico_tratante_id").eq("servicio_id", servicioId).single())
      .data!.medico_tratante_id;
  const antes = await tratante();
  await page.goto(`${LOCAL}/censo`);
  await page
    .getByRole("region", { name: "Pacientes del censo (datos de prueba)" })
    .locator("tr[data-clave]", { hasText: paciente })
    .locator('td[data-columna="edad"]')
    .click();
  const ficha = page.getByRole("dialog", { name: paciente, exact: true });
  const mas = ficha.getByRole("button", { name: "Abrir todo" });
  if ((await mas.getAttribute("aria-expanded")) !== "true") await mas.click();
  await ficha.getByRole("button", { name: /^Reasignar médico tratante/ }).click();
  await page
    .getByRole("dialog", { name: "Reasignar médico tratante" })
    .locator("button:not([disabled])")
    .filter({ hasText: /pacientes?/ })
    .first()
    .click();
  await expect.poll(tratante).not.toBe(antes);
}

test("titular con segundo factor y suplente: Servicio y acciones del jefe en la ficha", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const j = await sembrarJefatura();
  const paciente = "Paciente Prueba Acceso Jefe";
  const residente = await dispositivoDe(j.servicioId, j.residente);
  const ingreso = await residente.schema("app").rpc("fn_ingresar_paciente", {
    p_diagnostico_cie10: "T14.2",
    p_clave_idempotencia: crypto.randomUUID(),
    p_nombre_completo: paciente,
    p_via_ingreso: "urgencias",
    p_nss: String(1_000_000_000 + Math.floor(Math.random() * 8_999_999_999)).slice(0, 10),
    p_agregado: "1M1980OR",
    p_diagnostico_texto: "Fractura de prueba",
  });
  expect(ingreso.error).toBeNull();
  const nuevo = () =>
    browser.newContext({
      baseURL: LOCAL,
      viewport: { width: 1440, height: 900 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });

  // Titular: contraseña y, la primera vez, registra su huella o cara.
  exigirSegundoFactor(await idDe(j.servicioId, j.jefe));
  const ctxTitular = await nuevo();
  const titular = await ctxTitular.newPage();
  await autenticadorVirtual(ctxTitular, titular);
  await titular.goto(`${LOCAL}/entrar`);
  await titular.getByLabel("Correo").fill(j.correo);
  await titular.getByLabel("Contraseña").fill(j.contrasena);
  await titular.getByRole("button", { name: "Entrar" }).click();
  await expect(titular).toHaveURL(/\/entrar\/segundo-factor/);
  await titular.goto(`${LOCAL}/jefatura/servicio`);
  await expect(titular).toHaveURL(/\/entrar\/segundo-factor/); // sin passkey no entra
  await titular.getByRole("button", { name: "Registrar huella o cara" }).click();
  await expect(titular).toHaveURL(/\/jefatura/);
  await accionesDeJefe(titular, j.servicioId, "501", paciente);
  await ctxTitular.close();

  // Suplente (médico de base) en su periodo, con su propia cuenta y passkey.
  const suplenteId = await idDe(j.servicioId, j.medicos[2]);
  nombrarSuplenteHoy(suplenteId);
  const token = await crearInstalacionCuenta(suplenteId);
  const ctxSuplente = await nuevo();
  const suplente = await ctxSuplente.newPage();
  await autenticadorVirtual(ctxSuplente, suplente);
  await suplente.goto(`${LOCAL}/instalar/${token}`);
  await suplente.getByLabel("Correo").fill(`suplente-${Date.now()}@ejemplo.test`);
  await suplente.getByLabel("Contraseña", { exact: true }).fill("Suplente-de-prueba-2");
  await suplente.getByLabel("Escríbela otra vez").fill("Suplente-de-prueba-2");
  await suplente.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(suplente).toHaveURL(/\/entrar\/segundo-factor/);
  await suplente.getByRole("button", { name: "Registrar huella o cara" }).click();
  await expect(suplente).toHaveURL(/\/jefatura$/);
  await accionesDeJefe(suplente, j.servicioId, "502", paciente);
  await ctxSuplente.close();
});
