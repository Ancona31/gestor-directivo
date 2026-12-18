import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { dispositivoDe, haySupabase, ipDePrueba } from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso, estudioDeImagen } from "./apoyo/censo";
import { camasDelCatalogo, completarProtocolo, pacienteEn } from "./apoyo/salidas";

/**
 * Capturas de otro servicio y "Programar" (docs/capturas/f1-otro-servicio-programar/), 390 y
 * 1440, claro y oscuro. Solo con CAPTURAS_OTRO_SERVICIO=1.
 */
test.skip(!haySupabase || !process.env.CAPTURAS_OTRO_SERVICIO, "Solo con CAPTURAS_OTRO_SERVICIO=1");
test.setTimeout(300_000);
const DIR = resolve("docs/capturas/f1-otro-servicio-programar");
mkdirSync(DIR, { recursive: true });

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const boton = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
async function foto(page: Page, n: string) {
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${DIR}/${n}.jpg`, type: "jpeg", quality: 74 });
}
async function abrir(page: Page, ruta: string) {
  await page.goto(ruta);
  await page.waitForLoadState("load");
}

for (const [ancho, alto, tema] of [
  [390, 844, "light"],
  [390, 844, "dark"],
  [1440, 900, "light"],
  [1440, 900, "dark"],
] as const) {
  test(`capturas ${ancho} ${tema}`, async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: alto },
      deviceScaleFactor: ancho === 390 ? 2 : 1,
      colorScheme: tema,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    const n = (x: string) => `${ancho}-${tema === "light" ? "claro" : "oscuro"}-${x}`;
    const s = await sembrarCensoIngreso();
    await camasDelCatalogo(s, ["101", "102", "103", "104", "105", "106"]);
    const interna = await pacienteEn(s, {
      nombre: "Paciente Prueba Interna",
      cama: "MI-214",
      otroServicio: { servicio: "Medicina interna", motivo: "Manejo conjunto" },
    });
    await pacienteEn(s, {
      nombre: "Paciente Prueba Cardio",
      otroServicio: { servicio: "Cardiología", motivo: "Infarto" },
    });
    const piso = await pacienteEn(s, { nombre: "Paciente Prueba Piso", cama: "101" });
    const listo = await pacienteEn(s, {
      nombre: "Paciente Prueba Listo",
      cama: "102",
      protocolo: true,
    });
    const cond = await pacienteEn(s, {
      nombre: "Paciente Prueba Detenido",
      cama: "103",
      protocolo: true,
    });
    const preg = await pacienteEn(s, {
      nombre: "Paciente Prueba Pregunta",
      cama: "CG-7",
      otroServicio: { servicio: "Cirugía general", motivo: "Sepsis", porDefinir: true },
    });
    await completarProtocolo(s, listo.estanciaId);
    await completarProtocolo(s, cond.estanciaId);
    const c = await dispositivoDe(s.servicioId, s.medicos[0].nombre);
    const { data: prog } = await c
      .from("pendientes")
      .select("id")
      .eq("estancia_id", cond.estanciaId)
      .eq("tipo", "programar_cirugia")
      .eq("estado", "abierto")
      .single();
    await c.schema("app").rpc("fn_detener_programar", {
      p_pendiente: prog!.id,
      p_motivo: "otro",
      p_texto: "Valoración por otro servicio",
    } as never);

    await entrarComoResidente(page, s);

    // Censo: la cama real de otro servicio y "Sin cama", con su color.
    await abrir(page, "/censo");
    await expect(
      page
        .getByRole("button", { name: /MI-214/ })
        .or(page.getByRole("row", { name: /Paciente Prueba Interna/ }))
        .first(),
    ).toBeVisible({
      timeout: 20_000,
    });
    await foto(page, n("01-censo-cama-otro-servicio"));
    await abrir(page, `/censo?paciente=${interna.estanciaId}`);
    await expect(page.getByRole("heading", { name: "Paciente Prueba Interna" }).last()).toBeVisible(
      {
        timeout: 20_000,
      },
    );
    await foto(page, n("02-ficha-otro-servicio"));

    // Ingreso por otro servicio: "¿Va a requerir cirugía?".
    await abrir(page, "/censo/ingresar?via=otro_servicio");
    await page.getByRole("dialog").getByLabel("NSS").fill("9912345678");
    await boton(page, "Continuar").click();
    await page.getByRole("dialog").getByLabel("Agregado").fill("1M1970OR");
    await boton(page, "Continuar").click();
    await page.getByLabel("Nombre completo").fill("Paciente Prueba Ingreso");
    await boton(page, "Continuar").click();
    await boton(page, /Fractura de la diáfisis de la tibia/).click();
    await page
      .getByRole("dialog")
      .getByLabel("Complemento diagnóstico")
      .fill("Fractura de diáfisis tibial");
    await boton(page, "Continuar").click();
    await boton(page, /Izquierdo/).click();
    await estudioDeImagen(page);
    await boton(page, /Medicina Interna/).click();
    await page.getByRole("dialog").getByLabel("Cama del otro servicio").fill("214-B");
    await boton(page, "Continuar").click();
    await expect(pregunta(page)).toHaveText("¿Quién lo lleva?");
    await boton(page, /^Interconsulta/).click();
    await expect(pregunta(page)).toHaveText("¿Va a requerir cirugía?");
    await foto(page, n("03-ingreso-requiere-cirugia"));

    // La pregunta pendiente ("No se sabe" al ingresar).
    await abrir(page, `/censo/${preg.estanciaId}/requiere-cirugia`);
    await expect(pregunta(page)).toHaveText("¿Va a requerir cirugía?");
    await foto(page, n("04-pregunta-pendiente"));

    // Otro servicio: manejo conjunto (0556).
    await abrir(page, `/censo/${piso.estanciaId}/otro-servicio`);
    await expect(pregunta(page)).toHaveText("¿Manejo conjunto o pasa a su cargo?");
    await boton(page, /^Manejo conjunto/).click();
    await expect(pregunta(page)).toHaveText("¿Con qué servicio?");
    await foto(page, n("05-pasa-servicio"));
    await boton(page, /^Cardiología/).click();
    await boton(page, /^Infarto/).click();
    await expect(pregunta(page)).toHaveText("¿Y su cama?");
    await foto(page, n("06-pasa-cama"));
    await boton(page, /^Pasa a una cama de Cardiología/).click();
    await page.getByRole("dialog").getByLabel("Cama", { exact: true }).fill("UC-3");
    await boton(page, "Continuar").click();
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await foto(page, n("07-pasa-resumen"));

    // Regresa a Ortopedia con cama.
    await abrir(page, `/censo/${interna.estanciaId}/regresa`);
    await expect(pregunta(page)).toHaveText("¿A qué cama regresa?");
    await foto(page, n("08-regresa-cama"));

    // Programar sin pregunta: listo con su evidencia, «Algo lo detiene» y lo que le falta.
    await abrir(page, `/censo/${listo.estanciaId}/programar`);
    await expect(page.locator("[data-estado-programar='listo']")).toBeVisible({ timeout: 20_000 });
    await foto(page, n("09-programar-listo"));
    await page.getByRole("button", { name: "Algo lo detiene" }).click();
    await expect(pregunta(page)).toHaveText("¿Qué lo detiene?");
    await foto(page, n("10-programar-algo-lo-detiene"));
    await abrir(page, `/censo/${cond.estanciaId}/programar`);
    await expect(page.locator("[data-estado-programar='le_falta']")).toContainText(
      "Completar protocolo",
      { timeout: 20_000 },
    );
    await foto(page, n("11-programar-completar-protocolo"));
    await abrir(page, `/censo?paciente=${cond.estanciaId}`);
    await expect(
      page.getByText(/Completar protocolo · Falta: Valoración por otro servicio/).last(),
    ).toBeVisible({
      timeout: 20_000,
    });
    await foto(page, n("12-ficha-programar-completar-protocolo"));
    await abrir(page, "/hoy");
    await expect(page.getByRole("button", { name: /Por programar/ }).first()).toBeVisible({
      timeout: 20_000,
    });
    await foto(page, n("13-hoy-por-programar"));
    await ctx.close();
  });
}
