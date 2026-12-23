import { resolve } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { guardarCaptura } from "./apoyo/captura";
import { escribirPin } from "./apoyo/entrada";
import { haySupabase, ipDePrueba, psql, sembrarJefatura, type Jefatura } from "./apoyo/supabase";

/**
 * Capturas de la segunda entrega del registro con enlace (la colegiada, 1101): el formulario con
 * las categorías de la colegiada y la lista cerrada de servicios, y la bandeja con el filtro
 * «Colegiada», a 390 y 1280 px en claro. Revisa que nada se desborde a lo ancho.
 * Solo con CAPTURAS_ACCESO=1. Nombres y hospital ficticios.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_ACCESO, "Solo con CAPTURAS_ACCESO=1");
test.setTimeout(300_000);

const RAIZ = resolve("docs/especificacion/origen/capturas/acceso-registro");
const PIN = "604827";
const ANCHOS = [
  { ancho: 390, alto: 844, movil: true },
  { ancho: 1280, alto: 860, movil: false },
] as const;
const SERVICIOS: [string, string, boolean][] = [
  ["Anestesiología", "ZAN", true],
  ["Angiología", "ZAG", true],
  ["Cirugía Plástica y Reconstructiva", "ZCP", true],
  ["Urología", "ZUR", true],
  ["Neurocirugía", "ZNC", true],
  ["Enfermería quirúrgica", "ZEQ", false],
  ["CEyE", "ZCE", false],
  ["Almacén", "ZAL", false],
];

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

async function captura(page: Page, nombre: string, ancho: number) {
  await page.waitForTimeout(400);
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sobra).toBeLessThanOrEqual(1);
  await guardarCaptura(page, `${RAIZ}/app2-${ancho}-claro-${nombre}`);
}

async function entrarJefe(page: Page, j: Jefatura) {
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/);
}

for (const ancho of ANCHOS) {
  test(`capturas de la colegiada en el registro a ${ancho.ancho} px`, async ({ browser }) => {
    const j = await sembrarJefatura();
    psql(`insert into privado.colegiada_anfitrion (unidad_id, servicio_id)
            select unidad_id, id from public.servicios where id = '${j.servicioId}';
          insert into public.servicios_hospital (unidad_id, servicio_id, nombre, abreviatura, color, opera)
          select s.unidad_id, s.id, x.nombre, x.abreviatura, x.color, x.opera
            from public.servicios s,
                 (values ${SERVICIOS.map(([n, a, o], i) => `('${n}', '${a}', ${i % 12}, ${o})`).join(", ")})
                   as x (nombre, abreviatura, color, opera)
           where s.id = '${j.servicioId}'`);
    const jefe = await contexto(browser, ancho);
    await entrarJefe(jefe.page, j);
    await jefe.page.goto("/jefatura/accesos");
    const enlace = jefe.page.locator("[data-invitar] [data-enlace-invitacion]");
    await expect(enlace).toBeVisible();
    const codigo = (await enlace.innerText()).replace(/\s+/g, "").match(/r\/([a-z0-9-]+)$/)![1]!;

    const personas = [
      {
        nombre: "Andrea Poot Chan",
        radio: /^Médico de otra especialidad/,
        servicio: "Anestesiología",
      },
      { nombre: "Rosa Canul May", radio: /^Asistente de la colegiada/, servicio: "CEyE" },
      { nombre: "Mariana Euán Pech", radio: /^Residente/, anio: "R2" },
    ];
    for (const [i, p] of personas.entries()) {
      const tel = await contexto(browser, ancho);
      await tel.page.goto(`/r/${codigo}`);
      await expect(tel.page.getByRole("heading", { name: "Pide tu acceso" })).toBeVisible();
      await tel.page.getByLabel("Nombre completo").fill(p.nombre);
      await tel.page.getByRole("radio", { name: p.radio }).click();
      if (p.servicio) await tel.page.getByRole("radio", { name: p.servicio, exact: true }).click();
      if (p.anio) await tel.page.getByRole("button", { name: p.anio, exact: true }).click();
      if (i === 0) await captura(tel.page, "01-formulario-medico-colegiada", ancho.ancho);
      if (i === 1) await captura(tel.page, "02-formulario-asistente-colegiada", ancho.ancho);
      await tel.page.getByRole("button", { name: "Continuar" }).click();
      await escribirPin(tel.page, PIN);
      await expect(tel.page.getByText("Escríbelo otra vez", { exact: true })).toBeVisible();
      await escribirPin(tel.page, PIN);
      await expect(
        tel.page.getByRole("heading", { name: "Tu solicitud está con Jefatura" }),
      ).toBeVisible();
      await tel.c.close();
    }

    await jefe.page.goto("/configuracion/personas");
    const bandeja = jefe.page.locator("[data-bandeja-solicitudes]");
    await expect(bandeja.getByText("Andrea Poot Chan")).toBeVisible();
    await captura(jefe.page, "03-bandeja-todas", ancho.ancho);
    await bandeja
      .locator("label")
      .filter({ hasText: /^Colegiada$/ })
      .click();
    await expect(bandeja.getByText("Mariana Euán Pech")).toHaveCount(0);
    await captura(jefe.page, "04-bandeja-filtro-colegiada", ancho.ancho);
    await jefe.c.close();
  });
}
