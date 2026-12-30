import { resolve } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { guardarCaptura } from "./apoyo/captura";
import { escribirPin } from "./apoyo/entrada";
import { haySupabase, ipDePrueba, sembrarJefatura, type Jefatura } from "./apoyo/supabase";

/**
 * Capturas de la app real del registro con enlace (maqueta acceso-registro.html): invitar,
 * formulario, crear PIN, solicitud enviada, aviso del tablero y bandeja, a 390 y 1280 px en claro.
 * Cada una revisa además que la página no se desborde a lo ancho. Solo con CAPTURAS_ACCESO=1.
 * Nombres y hospital ficticios.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_ACCESO, "Solo con CAPTURAS_ACCESO=1");
test.setTimeout(300_000);

const RAIZ = resolve("docs/especificacion/origen/capturas/acceso-registro");
const PIN = "604827";
const ANCHOS = [
  { ancho: 390, alto: 844, movil: true },
  { ancho: 1280, alto: 860, movil: false },
] as const;

async function contexto(browser: Browser, ancho: (typeof ANCHOS)[number]) {
  const c = await browser.newContext({
    viewport: { width: ancho.ancho, height: ancho.alto },
    deviceScaleFactor: 2,
    isMobile: ancho.movil,
    hasTouch: ancho.movil,
    colorScheme: "light",
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return { c, page: await c.newPage() };
}

async function sinDesborde(page: Page) {
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(ancho).toBeLessThanOrEqual(1);
}

async function captura(page: Page, nombre: string, ancho: number) {
  await page.waitForTimeout(400);
  await sinDesborde(page);
  await guardarCaptura(page, `${RAIZ}/app-${ancho}-claro-${nombre}`);
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

for (const ancho of ANCHOS) {
  test(`capturas del registro con enlace a ${ancho.ancho} px`, async ({ browser }) => {
    const j = await sembrarJefatura();
    const jefe = await contexto(browser, ancho);
    await entrarJefe(jefe.page, j);
    await jefe.page.goto("/jefatura/accesos");
    const enlace = jefe.page.locator("[data-invitar] [data-enlace-invitacion]");
    await expect(enlace).toBeVisible();
    const codigo = (await enlace.innerText()).replace(/\s+/g, "").match(/r\/([a-z0-9-]+)$/)![1]!;
    await jefe.page.locator("[data-invitar]").scrollIntoViewIfNeeded();
    await captura(jefe.page, "01-invitar", ancho.ancho);

    // Tres personas piden acceso (una se parece a alguien que ya está).
    const personas = [
      { nombre: "Mariana Euán Pech", anio: "R2" },
      { nombre: "Emilio Tun Cauich", anio: "Rotante" },
      { nombre: j.medicos[0]!.replace("Dr. ", ""), anio: null },
    ];
    for (const [i, p] of personas.entries()) {
      const tel = await contexto(browser, ancho);
      await tel.page.goto(`/r/${codigo}`);
      await expect(tel.page.getByRole("heading", { name: "Pide tu acceso" })).toBeVisible();
      await tel.page.getByLabel("Nombre completo").fill(p.nombre);
      if (p.anio) {
        await tel.page.getByRole("radio", { name: /^Residente/ }).click();
        await tel.page.getByRole("button", { name: p.anio, exact: true }).click();
      } else {
        await tel.page.getByRole("radio", { name: /^Médico de base de/ }).click();
        await tel.page.getByLabel("Tu matrícula").fill("99001122");
      }
      if (i === 0) await captura(tel.page, "02-formulario", ancho.ancho);
      await tel.page.getByRole("button", { name: "Continuar" }).click();
      await escribirPin(tel.page, PIN);
      if (i === 0) {
        await expect(tel.page.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
        await captura(tel.page, "03-crear-pin", ancho.ancho);
      }
      await escribirPin(tel.page, PIN);
      await expect(
        tel.page.getByRole("heading", { name: "Tu solicitud está con Jefatura" }),
      ).toBeVisible();
      if (i === 0) await captura(tel.page, "04-solicitud-enviada", ancho.ancho);
      await tel.c.close();
    }

    await jefe.page.goto("/jefatura");
    await expect(jefe.page.locator('[data-decision="solicitudes"]')).toBeVisible();
    await captura(jefe.page, "05-aviso-tablero", ancho.ancho);

    await jefe.page.goto("/jefatura/accesos#solicitudes");
    await expect(jefe.page.locator("[data-bandeja-solicitudes] [data-parecido]")).toBeVisible();
    await jefe.page.locator("[data-bandeja-solicitudes]").scrollIntoViewIfNeeded();
    await captura(jefe.page, "06-bandeja", ancho.ancho);
    await jefe.c.close();
  });
}
