import { expect, test, type Page } from "@playwright/test";
import {
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  revocarSesion,
  sesionesDe,
} from "./apoyo/supabase";
import {
  materialSiLoPide,
  entrarComoResidente,
  estanciaDe,
  nssFicticio,
  sembrarCensoIngreso,
  irAlCensoTrasIngresar,
  estudioDeImagen,
} from "./apoyo/censo";

/** Estados reales del embudo de ingreso: borrador, red, doble toque, sesión vencida, teclado. */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

async function hastaElResumenAMano(page: Page, nss: string) {
  await page.goto("/censo/ingresar?via=urgencias");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1980OR");
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill("Paciente Prueba Estados");
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page).getByLabel("Complemento diagnóstico").fill("Fractura de radio distal");
  await opcion(page, "Continuar").click();
  await opcion(page, /Izquierdo/).click();
  await estudioDeImagen(page);
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
}

test("borrador: ✕ guarda lo capturado y Retomar vuelve a la misma pregunta", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  await page.goto("/censo/ingresar?via=urgencias");
  await embudo(page).getByLabel("NSS").fill(nssFicticio());
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1980OR");
  await opcion(page, "Continuar").click();
  await expect(pregunta(page)).toHaveText("¿Cómo se llama?");
  await page.getByLabel("Nombre completo").fill("Paciente Prueba Borrador");
  await embudo(page).getByRole("button", { name: "Cerrar y guardar borrador" }).click();
  await expect(page.getByText("Borrador · Urgencias")).toBeVisible();
  await expect(page.getByText(/Paciente Prueba Borrador · faltan/)).toBeVisible();
  // Sin fotos en el borrador.
  const guardado = await page.evaluate(() => JSON.stringify(Object.entries(sessionStorage)));
  expect(guardado).toContain("Paciente Prueba Borrador");
  expect(guardado).not.toMatch(/data:image|base64/);
  await page.getByRole("button", { name: "Retomar" }).click();
  await expect(pregunta(page)).toHaveText("¿Cómo se llama?");
  await expect(page.getByLabel("Nombre completo")).toHaveValue("Paciente Prueba Borrador");
  await embudo(page).getByRole("button", { name: "Atrás" }).click();
  await expect(embudo(page).getByLabel("Agregado")).toHaveValue("1M1980OR");
});

test("falla de red al confirmar: se conserva todo y el reintento (doble toque) ingresa una sola vez", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  await hastaElResumenAMano(page, nss);
  let cortar = true;
  await page.route("**/censo/ingresar**", (r) => {
    if (cortar && r.request().method() === "POST") {
      cortar = false;
      return r.abort("internetdisconnected");
    }
    return r.continue();
  });
  await opcion(page, "Ingresar al censo").click();
  await expect(embudo(page).getByText("No llegó la respuesta")).toBeVisible();
  await expect(
    actual(page).getByRole("heading", { name: "Paciente Prueba Estados" }),
  ).toBeVisible();
  await opcion(page, "Ingresar al censo").dblclick();
  await irAlCensoTrasIngresar(page);
  const p = await estanciaDe(nss, s.unidadId);
  expect(p?.estancias).toHaveLength(1);
});

test("sesión vencida al confirmar: lo dice claro, no guarda y el borrador queda", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  await hastaElResumenAMano(page, nss);
  for (const x of await sesionesDe(s.servicioId)) if (!x.revocada_en) await revocarSesion(x.id);
  await opcion(page, "Ingresar al censo").click();
  await expect(embudo(page).getByText("Tu sesión terminó", { exact: true })).toBeVisible();
  const guardado = await page.evaluate(() => JSON.stringify(Object.entries(sessionStorage)));
  expect(guardado).toContain(nss);
  expect(await estanciaDe(nss, s.unidadId)).toBeNull();
});

test("teclado y movimiento reducido: Alt+← es Atrás, dígitos al renglón de la batería, Escape cierra con borrador", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  await hastaElResumenAMano(page, nssFicticio());
  // Atrás sigue el historial: del resumen al material (0968) que se contestó antes, y de ahí a la cama.
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  await opcion(page, /^Espera cama en urgencias/).click();
  await opcion(page, /^Acaba de llegar/).click();
  await opcion(page, /No, ninguna/).click();
  await opcion(page, /Sin alergias conocidas/).click();
  await opcion(page, /No toma/).click();
  await opcion(page, /^Sí, se va a operar/).click();
  await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
  await opcion(page, /^No requiere material/).click();
  // Batería (30-nov): la fecha de un toque y el foco ya en el primer renglón numérico.
  await actual(page).getByRole("radio", { name: "Hoy", exact: true }).click();
  await expect(pregunta(page)).toHaveText("Resultados de laboratorio");
  await expect(actual(page).locator('input[data-bateria-campo="hb"]')).toBeFocused();
  await page.keyboard.type("9.4");
  await expect(actual(page).locator('input[data-bateria-campo="hb"]')).toHaveValue("9.4");
  await expect(actual(page).getByText("Menor de 10 g/dL · quedará en rojo")).toBeVisible();
  // Nota discreta, no bloque rojo.
  await expect(actual(page).locator("[data-riesgo]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByText("Borrador · Urgencias")).toBeVisible();
});
