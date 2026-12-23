import { devices, expect, test, webkit, type Browser, type Page } from "@playwright/test";
import { haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import {
  materialSiLoPide,
  entrarComoResidente,
  irAlCensoTrasIngresar,
  nssFicticio,
  sembrarCensoIngreso,
  type ServicioCenso,
  estudioDeImagen,
} from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";

/**
 * Cuelgue del 3-dic (docs/decisiones/2026-12-03-reingreso-y-cuelgue-del-ingreso.md; causa en
 * docs/estado/reportes/m1-reingreso-y-cuelgue.md): dar «Alta voluntaria» llenando sus datos →
 * regresar al censo → «Ingresar» dejaba la pantalla en blanco en la app instalada. Next conservaba
 * oculta la visita anterior a /censo/ingresar con su estado (cerrada, o en el resumen de un ingreso
 * ya confirmado) y la volvía a mostrar tal cual. Teléfono (390 px, táctil), navegación dentro de la
 * app sin recargar, como la PWA. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
/** El + de la barra de pestañas o del censo (lo que esté a la vista). */
const botonIngresar = (page: Page) => page.locator('a[href="/censo/ingresar"]:visible').first();

async function telefono(browser: Browser, motor: "chromium" | "webkit") {
  const nav =
    motor === "webkit" ? await webkit.launch({ executablePath: webkit.executablePath() }) : browser;
  const ctx = await nav.newContext({
    ...(motor === "webkit"
      ? devices["iPhone 13"]
      : {
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 3,
        }),
    baseURL: test.info().project.use.baseURL,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  return {
    page: await ctx.newPage(),
    cerrar: () => (motor === "webkit" ? nav.close() : ctx.close()),
  };
}

/**
 * Entra como residente y llega al censo con una carga completa que trae como referente otra
 * pantalla de la app (lo normal en la app instalada tras desbloquearla o tras su enlace).
 */
async function alCenso(page: Page, s: ServicioCenso) {
  await entrarComoResidente(page, s);
  await page.goto("/censo", { referer: new URL("/hoy", page.url()).toString() });
  await page.waitForLoadState("networkidle");
}

/** Ficha → «Más» → «Alta voluntaria», llenando lo que pida, y de regreso al censo. */
async function altaVoluntaria(page: Page, nombre: string) {
  await page.getByText(nombre).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: "Abrir todo" }).first().click();
  await page
    .getByRole("link", { name: /^Alta voluntaria/ })
    .first()
    .click();
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await opcion(page, /^Por sus medios/).click();
  // Con pendientes abiertos, el embudo pregunta qué pasa con ellos.
  await expect(pregunta(page)).toHaveText(/pendientes? abiertos?|Revisa y confirma/);
  if ((await pregunta(page).textContent())?.includes("abierto"))
    await opcion(page, "Ya no aplican").click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await opcion(page, "Egresar · Alta voluntaria").click();
  // De regreso al censo, con la barra del egreso y su «Deshacer».
  await expect(page).toHaveURL(/\/censo(\?|$)/);
  await expect(page.getByRole("button", { name: /Deshacer/ }).first()).toBeVisible();
}

/** «¿Por dónde llega?» abierta DE VERDAD (no un <dialog> cerrado o transparente en el DOM). */
async function tarjetaAbierta(page: Page) {
  const tarjeta = page.locator("dialog[open]").filter({ hasText: "¿Por dónde llega?" });
  await expect(tarjeta).toHaveCount(1);
  await expect(tarjeta.getByRole("button", { name: /^Urgencias/ })).toBeVisible();
  // Lo que hay en el centro de la pantalla es la tarjeta (antes: el fondo vacío).
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
        return Boolean(el?.closest("dialog[open]"));
      }),
    )
    .toBe(true);
  // Y no es el resumen de una visita anterior.
  await expect(page.getByText("Revisa y confirma").filter({ visible: true })).toHaveCount(0);
}

for (const motor of ["chromium", "webkit"] as const) {
  test(`${motor} · abrió «Ingresar» y lo canceló; alta voluntaria; «Ingresar» otra vez muestra «¿Por dónde llega?»`, async ({
    browser,
  }) => {
    const { page, cerrar } = await telefono(browser, motor);
    try {
      const s = await sembrarCensoIngreso();
      const nombre = `Paciente Prueba Voluntaria ${s.sufijo}`;
      await pacienteEn(s, { nombre, cama: "206", protocolo: true, ingresoHaceHoras: 20 });
      await alCenso(page, s);
      // Abre «Ingresar» y se arrepiente (✕ de la tarjeta): vuelve al censo.
      await botonIngresar(page).click();
      await tarjetaAbierta(page);
      await page.locator("dialog[open]").getByRole("button", { name: "Cancelar" }).click();
      await expect(page).toHaveURL(/\/censo$/);
      // Los pasos de Ángel.
      await altaVoluntaria(page, nombre);
      await botonIngresar(page).click();
      await expect(page).toHaveURL(/\/censo\/ingresar$/);
      await tarjetaAbierta(page);
      // Y el embudo se puede usar.
      await page.getByRole("button", { name: /^Urgencias/ }).click();
      await expect(pregunta(page)).toBeVisible();
    } finally {
      await cerrar();
    }
  });
}

test("ingresó por la app; alta voluntaria; «Ingresar» otra vez empieza de cero, no en el resumen anterior", async ({
  browser,
}) => {
  const { page, cerrar } = await telefono(browser, "chromium");
  try {
    const s = await sembrarCensoIngreso();
    await alCenso(page, s);
    const nombre = `Paciente Prueba Nuevo ${s.sufijo}`;
    await botonIngresar(page).click();
    await page.getByRole("button", { name: /^Urgencias/ }).click();
    await expect(pregunta(page)).toBeVisible();
    await escribirIdentidad(page, nombre, nssFicticio(), "1M1960OR");
    await opcion(page, /Fractura de la epífisis inferior del radio/).click();
    await embudo(page)
      .getByLabel("Complemento diagnóstico")
      .fill("Fractura de radio distal izquierdo");
    await opcion(page, "Continuar").click();
    await estudioDeImagen(page);
    await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
    await embudo(page)
      .getByRole("button", { name: /Ir al resumen/ })
      .click();
    await materialSiLoPide(page);
    await opcion(page, "Ingresar al censo").click();
    await irAlCensoTrasIngresar(page);
    await altaVoluntaria(page, nombre);
    await botonIngresar(page).click();
    await expect(page).toHaveURL(/\/censo\/ingresar$/);
    await tarjetaAbierta(page);
  } finally {
    await cerrar();
  }
});

/** Identidad a mano: el NSS primero; si no está en el servicio, siguen agregado y nombre. */
async function escribirIdentidad(page: Page, nombre: string, nss: string, agregado: string) {
  await expect(pregunta(page)).toHaveText("Número de seguridad social");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await expect(pregunta(page)).toHaveText("Agregado");
  await embudo(page).getByLabel("Agregado").fill(agregado);
  await opcion(page, "Continuar").click();
  await expect(pregunta(page)).toHaveText("¿Cómo se llama?");
  await embudo(page).getByLabel("Nombre completo").fill(nombre);
  await opcion(page, "Continuar").click();
}
