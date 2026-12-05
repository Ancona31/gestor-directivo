import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import {
  exigirSegundoFactor,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

// PIN del jefe (0597): Ángel, 5 dic, «para cuando estoy en la computadora, necesito el PIN del
// jefe» y «no me vas a dejar fuera nomás porque un pendejo se quiere entrar a mi computadora y me
// bloquee». El teléfono (passkey por QR) lo representa el autenticador virtual de Chromium.
// Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 1440, height: 900 } });

// WebAuthn no acepta una IP como rpID: las pruebas con passkey van por http://localhost.
const LOCAL = `http://localhost:${process.env.E2E_PUERTO ?? 3100}`;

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

/** Cierra solo la sesión de Auth (como entrar otro día): la cookie del equipo se queda. */
async function cerrarSesion(context: BrowserContext) {
  await context.clearCookies({ name: /^sb-/ });
}

async function contrasena(page: Page, j: Jefatura) {
  await page.goto(`${LOCAL}/entrar`);
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
}

/** Método con que quedó verificada la última sesión de Auth de la cuenta del jefe. */
function ultimoMetodo(servicioId: string): string {
  return psql(`select v.metodo from privado.segundo_factor_sesiones v
                 join public.personal p on p.auth_user_id = v.user_id
                where p.servicio_id = '${servicioId}' and p.tipo = 'jefe'
                order by v.verificado_en desc limit 1`);
}

test("PIN del jefe: lo crea con passkey, entra con él, 5 fallos lo bloquean sin quitar la passkey y lo desbloquea", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const j = await sembrarJefatura();
  exigirSegundoFactor(await idDe(j.servicioId, j.jefe));
  const context = await browser.newContext({
    baseURL: LOCAL,
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  const page = await context.newPage();
  await autenticadorVirtual(context, page);

  // Sin contraseña no hay pantalla de PIN.
  await page.goto(`${LOCAL}/entrar/verificar`);
  await expect(page).toHaveURL(/\/entrar(\?|$)/);

  // Primera vez: contraseña y registra su huella o cara; luego crea su PIN (sesión con passkey).
  await contrasena(page, j);
  await expect(page).toHaveURL(/\/entrar\/segundo-factor/);
  await page.getByRole("button", { name: "Registrar huella o cara" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  await page.goto(`${LOCAL}/jefatura/configuracion`);
  await page.getByRole("link", { name: /PIN de la computadora/ }).click();
  await expect(page).toHaveURL(/\/jefatura\/mi-pin$/);
  await page.getByRole("button", { name: "Crear mi PIN" }).click();
  const modal = page.getByRole("dialog", { name: "Crear mi PIN" });
  await modal.getByLabel("PIN nuevo").fill("2580");
  await modal.getByLabel("Escríbelo otra vez").fill("2580");
  await modal.getByRole("button", { name: "Guardar PIN" }).click();
  await expect(page.getByText("PIN creado.").first()).toBeVisible();

  // Otro día en la computadora: contraseña y «Usar mi PIN»; cuatro teclas y entra solo.
  await cerrarSesion(context);
  await contrasena(page, j);
  await expect(page).toHaveURL(/\/entrar\/verificar/);
  await expect(page.getByRole("button", { name: "Confirmar con huella o cara" })).toBeVisible();
  await page.getByRole("button", { name: "Usar mi PIN" }).click();
  await page.getByLabel("PIN", { exact: true }).pressSequentially("2580");
  await expect(page).toHaveURL(/\/jefatura$/);
  expect(ultimoMetodo(j.servicioId)).toBe("pin");

  // Con la sesión del PIN no se cambia el PIN: pide la huella o cara ahí mismo.
  await page.goto(`${LOCAL}/jefatura/mi-pin`);
  await expect(page.getByText(/confirma primero con tu teléfono, huella o cara/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Cambiar mi PIN" })).toHaveCount(0);

  // Alguien con la contraseña prueba PIN al azar: la pantalla ya abre en el PIN (último usado).
  await cerrarSesion(context);
  await contrasena(page, j);
  await expect(page).toHaveURL(/\/entrar\/verificar/);
  const campo = page.getByLabel("PIN", { exact: true });
  for (let restantes = 4; restantes >= 1; restantes--) {
    await campo.pressSequentially("1111");
    await expect(
      page.getByText(
        restantes === 1
          ? "PIN incorrecto. Te queda 1 intento."
          : `PIN incorrecto. Te quedan ${restantes} intentos.`,
      ),
    ).toBeVisible();
  }
  await campo.pressSequentially("1111");
  await expect(page.getByText(/^PIN bloqueado 10 min · entra con tu teléfono$/)).toBeVisible();
  // El bloqueo vale en el servidor (recargar no lo quita) y la passkey sigue en la misma pantalla.
  await page.reload();
  await expect(page.getByText(/^PIN bloqueado (9|10) min · entra con tu teléfono$/)).toBeVisible();
  await expect(page.getByLabel("PIN", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Confirmar con huella o cara" }).click();

  // Con la passkey: el aviso de los intentos y desbloquear al instante.
  await expect(page.getByText("Alguien intentó entrar con tu PIN")).toBeVisible();
  await expect(
    page.getByText(/Intentaron tu PIN 5 veces en .+ a las \d\d:\d\d\./).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Desbloquear mi PIN" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
  expect(ultimoMetodo(j.servicioId)).toBe("passkey");

  // Desbloqueado: en este mismo equipo el PIN vuelve a servir (la última vez fue con passkey,
  // así que la pantalla abre con ella y el PIN a un toque).
  await cerrarSesion(context);
  await contrasena(page, j);
  await expect(page).toHaveURL(/\/entrar\/verificar/);
  await page.getByRole("button", { name: "Usar mi PIN" }).click();
  await page.getByLabel("PIN", { exact: true }).pressSequentially("2580");
  await expect(page).toHaveURL(/\/jefatura$/);
  await context.close();
});
