import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { haySupabase, ipDePrueba, clienteDePruebas } from "./apoyo/supabase";
import {
  materialSiLoPide,
  entrarComoResidente,
  nssFicticio,
  prepararRecienIngresado,
  sembrarCensoIngreso,
  estudioDeImagen,
} from "./apoyo/censo";

/** Capturas de la ronda nocturna (docs/capturas/f1-ingreso-2/). Solo con CAPTURAS_INGRESO=1. */
test.skip(!haySupabase || !process.env.CAPTURAS_INGRESO, "Solo con CAPTURAS_INGRESO=1");
test.setTimeout(180_000);
const DIR = resolve("docs/capturas/f1-ingreso-2");
mkdirSync(DIR, { recursive: true });

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const boton = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
async function foto(page: Page, n: string) {
  await page.waitForTimeout(650);
  await page.screenshot({ path: `${DIR}/${n}.jpg`, type: "jpeg", quality: 72 });
}

for (const [ancho, alto, tema] of [
  [390, 844, "light"],
  [390, 844, "dark"],
  [1440, 900, "light"],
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
    await clienteDePruebas()
      .from("camas")
      .insert(
        ["301-A", "301-B", "302-A", "302-B", "303-A", "303-B"].map((identificador, orden) => ({
          unidad_id: s.unidadId,
          servicio_id: s.servicioId,
          identificador,
          orden,
        })),
      );
    const { estanciaId } = await prepararRecienIngresado(s);
    await entrarComoResidente(page, s);

    await page.goto("/censo/ingresar?via=urgencias");
    await page.getByRole("dialog").getByLabel("NSS").fill(nssFicticio());
    await boton(page, "Continuar").click();
    await page.getByRole("dialog").getByLabel("Agregado").fill("1M1960OR");
    await boton(page, "Continuar").click();
    await page.getByLabel("Nombre completo").fill("Paciente Prueba Ronda");
    await boton(page, "Continuar").click();
    await boton(page, /Fractura del cuello del fémur/).click();
    await page
      .getByRole("dialog")
      .getByLabel("Complemento diagnóstico")
      .fill("Fractura subcapital de cadera");
    await boton(page, "Continuar").click();
    await boton(page, /Derecho/).click();
    await estudioDeImagen(page);
    await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
    await foto(page, n("01-cama-catalogo"));
    await boton(page, /^Espera cama en urgencias/).click();
    await boton(page, /^Acaba de llegar/).click();
    await expect(pregunta(page)).toHaveText("¿Tiene enfermedades crónicas?");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Ir al resumen/ })
      .click();
    await materialSiLoPide(page);
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await actual(page)
      .getByRole("button", { name: /^Grave No/ })
      .click();
    await boton(page, /Sí, está grave/).click();
    await actual(page).getByRole("button", { name: "Traumatismo craneoencefálico" }).click();
    await foto(page, n("02-grave-motivo"));
    await boton(page, "Continuar").click();
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await foto(page, n("03-resumen-tratante-y-grave"));
    await boton(page, "Ingresar al censo").click();
    await expect(page.getByRole("button", { name: "Deshacer" })).toBeVisible();
    await page.locator("main").last().dispatchEvent("pointerdown");
    await foto(page, n("04-aviso-deshacer"));

    if (ancho === 390) {
      await page.goto(`/censo/${estanciaId}/protocolo`);
      await boton(page, /Aún no se piden/).click();
      for (const q of ["¿Ya tiene electrocardiograma?", "¿Ya tiene tele de tórax?"]) {
        await expect(pregunta(page)).toHaveText(q);
        await boton(page, /^Aún no/).click();
      }
      await boton(page, /^Apto con recomendaciones$/).click();
      await expect(pregunta(page)).toHaveText("¿Qué recomendaciones dejó?");
      await page
        .getByLabel("Recomendaciones")
        .fill("Tomar antihipertensivo la mañana de la cirugía");
      await foto(page, n("05-vpo-recomendaciones"));
      await boton(page, "Listo").click();
      await boton(page, /^No apto/).click();
      await expect(pregunta(page)).toHaveText("¿Por qué no fue apto?");
      await foto(page, n("06-vpa-no-apto-motivo"));
      await boton(page, "Seguir sin motivo").click();
      await expect(pregunta(page)).toHaveText("Revisa y guarda");
      await foto(page, n("07-protocolo-sin-motivo"));
    }
    await ctx.close();
  });
}
