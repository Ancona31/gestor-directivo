import { expect, test, type Page } from "@playwright/test";
import { haySupabase, ipDePrueba, motivoSinSupabase, clienteDePruebas } from "./apoyo/supabase";
import {
  materialSiLoPide,
  entrarComoResidente,
  estanciaDe,
  nssFicticio,
  prepararRecienIngresado,
  sembrarCensoIngreso,
  irAlCensoTrasIngresar,
  estudioDeImagen,
} from "./apoyo/censo";

/**
 * Decisiones de la ronda nocturna (docs/decisiones/2026-11-29-ronda-nocturna.md) en los embudos:
 * anular el ingreso con "Deshacer", comentario de las valoraciones, grave con motivo y camas
 * del catálogo del servicio.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const bd = () => clienteDePruebas();
const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

async function hastaElResumen(page: Page, nss: string) {
  await page.goto("/censo/ingresar?via=urgencias");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1980OR");
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill("Paciente Prueba Ronda");
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page).getByLabel("Complemento diagnóstico").fill("Fractura de radio distal");
  await opcion(page, "Continuar").click();
  await opcion(page, /Izquierdo/).click();
  await estudioDeImagen(page);
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
}

test("Deshacer tras ingresar: anula sin diálogos y vuelve al embudo con lo capturado", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  await hastaElResumen(page, nss);
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await opcion(page, "Ingresar al censo").click();
  await expect(page.getByRole("status").filter({ hasText: "ingresado" })).toBeVisible();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(page).toHaveURL(/\/censo\/ingresar\?retomar=/);
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).getByRole("heading", { name: "Paciente Prueba Ronda" })).toBeVisible();
  const e = (await estanciaDe(nss, s.unidadId))?.estancias?.[0];
  expect(e?.egreso_tipo).toBe("registro_invalido");
  // Se puede volver a ingresar con claves nuevas.
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);
  const activas = (await estanciaDe(nss, s.unidadId))?.estancias?.filter((x) => !x.egreso_en);
  expect(activas).toHaveLength(1);
});

test("grave desde el resumen: pide el motivo con sugerencias y lo guarda", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  await hastaElResumen(page, nss);
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await actual(page)
    .getByRole("button", { name: /^Grave No/ })
    .click();
  await opcion(page, /Sí, está grave/).click();
  await expect(pregunta(page)).toHaveText("¿Por qué está grave?");
  await expect(opcion(page, "Continuar")).toBeDisabled();
  await actual(page).getByRole("button", { name: "Traumatismo craneoencefálico" }).click();
  await opcion(page, "Continuar").click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).getByText("Entrará como: Recién ingresado")).toBeVisible();
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);
  const e = (await estanciaDe(nss, s.unidadId))?.estancias?.[0];
  expect(e?.grave).toBe(true);
  expect(e?.grave_motivo).toBe("Traumatismo craneoencefálico");
});

test("camas del catálogo: la rejilla ofrece las libres del catálogo", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  await bd()
    .from("camas")
    .insert(
      ["251", "252", "253"].map((identificador, orden) => ({
        unidad_id: s.unidadId,
        servicio_id: s.servicioId,
        identificador,
        orden,
      })),
    );
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  await hastaElResumen(page, nss);
  await expect(actual(page).getByText("Camas libres del piso ahora mismo.")).toBeVisible();
  await expect(actual(page).locator("[data-cama]")).toHaveCount(3);
  await actual(page).locator('[data-cama="253"]').click();
  await expect(pregunta(page)).toHaveText("¿Tiene enfermedades crónicas?");
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);
  expect((await estanciaDe(nss, s.unidadId))?.estancias?.[0]?.cama).toBe("253");
});

test("valoraciones: apto es un toque (sin texto); con recomendaciones exige el texto; no apto pide el porqué y se puede seguir sin él", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await prepararRecienIngresado(s);
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${estanciaId}/protocolo`);
  await opcion(page, /Aún no se piden/).click();
  for (const q of [
    "¿Ya tiene electrocardiograma?",
    "¿Ya tiene radiografía de la lesión?",
    "¿Ya tiene tele de tórax?",
  ]) {
    await expect(pregunta(page)).toHaveText(q);
    await opcion(page, /^Aún no/).click();
  }
  await expect(pregunta(page)).toHaveText("Valoración preoperatoria (VPO)");
  // «Con recomendaciones»: el texto es obligatorio y se escribe a mano (sin catálogo).
  await opcion(page, /^Apto con recomendaciones$/).click();
  await expect(pregunta(page)).toHaveText("¿Qué recomendaciones dejó?");
  await expect(
    actual(page).getByRole("button", { name: /Escribe las recomendaciones/ }),
  ).toBeDisabled();
  await expect(actual(page).getByRole("button", { name: /Antihipertensivo previo/ })).toHaveCount(
    0,
  );
  // Se arrepiente: era «Apto» a secas, que no lleva texto (un toque).
  await page.getByRole("button", { name: "Atrás" }).click();
  await expect(pregunta(page)).toHaveText("Valoración preoperatoria (VPO)");
  await opcion(page, /^Apto$/).click();
  await expect(pregunta(page)).toHaveText("Valoración preanestésica (VPA)");
  await opcion(page, /^No apto/).click();
  await expect(pregunta(page)).toHaveText("¿Por qué no fue apto?");
  await expect(actual(page).getByLabel("Motivo del no apto")).toBeFocused();
  await opcion(page, "Seguir sin motivo").click();
  await expect(pregunta(page)).toHaveText("Revisa y guarda");
  await expect(actual(page).getByRole("button", { name: /^VPA No apto Sin motivo/ })).toBeVisible();
  // Corrige: agrega el motivo con una sugerencia.
  await actual(page)
    .getByRole("button", { name: /^VPA No apto/ })
    .click();
  await expect(pregunta(page)).toHaveText("¿Por qué no fue apto?");
  await actual(page)
    .getByRole("button", { name: /TSH elevada/ })
    .click();
  await opcion(page, "Listo").click();
  await expect(
    actual(page).getByRole("button", { name: /^VPA No apto TSH elevada/ }),
  ).toBeVisible();
  await opcion(page, "Guardar protocolo").click();
  await expect(page).toHaveURL(/\/censo\?paciente=/, { timeout: 15_000 });
  const { data } = await bd()
    .from("valoraciones")
    .select("tipo, resultado, nota")
    .eq("estancia_id", estanciaId)
    .is("anulado_en", null);
  expect(data).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ tipo: "vpo", resultado: "apto", nota: null }),
      expect.objectContaining({
        tipo: "vpa",
        resultado: "no_apto",
        nota: "TSH elevada: control tiroideo antes de cirugía",
      }),
    ]),
  );
});

test("la pantalla final del ingreso espera el toque y cada botón lleva a donde dice", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  await hastaElResumen(page, nssFicticio());
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await opcion(page, "Ingresar al censo").click();
  await expect(page.locator("[data-prueba=resultado-ingreso]")).toHaveText("Ingresado al censo");
  await expect(page).toHaveURL(/\/censo\/ingresar\/listo\?/);
  const listo = page.url();
  // Antes se iba sola al censo a los 6 s: ahora se queda hasta que se toca algo.
  await page.waitForTimeout(8_000);
  await expect(page).toHaveURL(listo);
  await expect(page.getByText("En unos segundos")).toHaveCount(0);
  const estancia = new URL(listo).searchParams.get("e");

  await page.getByRole("link", { name: /^Completar protocolo/ }).click();
  await expect(page).toHaveURL(new RegExp(`/censo/${estancia}/protocolo$`));
  await page.goto(listo);
  await page.getByRole("link", { name: "Ingresar otro paciente" }).click();
  await expect(page).toHaveURL(/\/censo\/ingresar$/);
  await page.goto(listo);
  await page.getByRole("link", { name: "Ir al censo" }).click();
  await expect(page).toHaveURL(new RegExp(`/censo\\?paciente=${estancia}$`));
});
