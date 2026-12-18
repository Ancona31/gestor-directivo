import { expect, test, type Page } from "@playwright/test";
import { clienteDePruebas, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import {
  entrarComoResidente,
  estanciaDe,
  estudioDeImagen,
  irAlCensoTrasIngresar,
  nssFicticio,
  sembrarCensoIngreso,
  type ServicioCenso,
} from "./apoyo/censo";

/**
 * Fotos del estudio de imagen (1129), contra el Supabase local con datos ficticios, a 390 px.
 * Ingreso: el paso obligatorio «Fotos del estudio de la lesión» justo después del diagnóstico.
 *   · AP y lateral: «Estudio de imagen» (rx_lesion) resuelto con sus dos fotos (vista ap/lateral).
 *   · solo AP: también se resuelve; la lateral no deja pendiente.
 *   · sin estudio: el pendiente queda abierto (también sin protocolo) con su motivo.
 *   · no aplica: sin pendiente de imagen.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });
test.describe.configure({ timeout: 150_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

let s: ServicioCenso;
test.beforeAll(async () => {
  s = await sembrarCensoIngreso();
});

/** Urgencias hasta el paso de las fotos; devuelve el NSS. */
async function hastaLasFotos(page: Page, nombre: string) {
  await entrarComoResidente(page, s);
  const nss = nssFicticio();
  await page.goto("/censo/ingresar?via=urgencias");
  await page.waitForLoadState("load");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("1M1990OR");
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill(nombre);
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page)
    .getByLabel("Complemento diagnóstico")
    .fill("Fractura de radio distal izquierdo");
  await opcion(page, "Continuar").click();
  return nss;
}

/** De la cama al censo por «Ir al resumen». */
async function terminar(page: Page) {
  await opcion(page, /^Espera cama en urgencias/).click();
  await opcion(page, /^Acaba de llegar/).click();
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);
}

async function estudiosDe(nss: string) {
  const e = (await estanciaDe(nss, s.unidadId))!.estancias![0] as { id: string };
  const bd = clienteDePruebas();
  const { data: pend } = await bd
    .from("pendientes")
    .select("id, tipo, estado, datos")
    .eq("estancia_id", e.id)
    .eq("tipo", "rx_lesion");
  const { data: fotos } = await bd
    .from("adjuntos")
    .select("vista, pendiente_id")
    .eq("estancia_id", e.id)
    .eq("tipo", "estudio");
  return { pend: pend ?? [], fotos: fotos ?? [] };
}

test("ingreso con AP y lateral: el estudio de la lesión se cierra con sus dos fotos", async ({
  page,
}) => {
  const nss = await hastaLasFotos(page, `Paciente Prueba Foto Ap Lat ${s.sufijo}`);
  await estudioDeImagen(page, "ap_lateral");
  await terminar(page);
  const { pend, fotos } = await estudiosDe(nss);
  expect(pend).toHaveLength(1);
  expect(pend[0].estado).toBe("resuelto");
  expect(fotos.map((f) => f.vista).sort()).toEqual(["ap", "lateral"]);
  expect(fotos.every((f) => f.pendiente_id === pend[0].id)).toBe(true);
});

test("ingreso con solo AP: se cierra y la lateral no deja pendiente", async ({ page }) => {
  const nss = await hastaLasFotos(page, `Paciente Prueba Foto Ap ${s.sufijo}`);
  await estudioDeImagen(page, "ap");
  await terminar(page);
  const { pend, fotos } = await estudiosDe(nss);
  expect(pend.map((p) => p.estado)).toEqual(["resuelto"]);
  expect(fotos.map((f) => f.vista)).toEqual(["ap"]);
});

test("ingreso sin estudio: «Estudio de imagen» queda abierto con su motivo", async ({ page }) => {
  const nss = await hastaLasFotos(page, `Paciente Prueba Sin Estudio ${s.sufijo}`);
  await estudioDeImagen(page, "sin_estudio");
  await terminar(page);
  const { pend, fotos } = await estudiosDe(nss);
  expect(pend).toHaveLength(1);
  expect(pend[0].estado).toBe("abierto");
  expect((pend[0].datos as { sin_estudio?: { motivo?: string } }).sin_estudio?.motivo).toBe(
    "tomando",
  );
  expect(fotos).toHaveLength(0);
});

test("ingreso con «No aplica»: sin pendiente de imagen de la lesión", async ({ page }) => {
  const nss = await hastaLasFotos(page, `Paciente Prueba No Aplica ${s.sufijo}`);
  await estudioDeImagen(page, "no_aplica");
  await terminar(page);
  const { pend } = await estudiosDe(nss);
  expect(pend.filter((p) => p.estado === "abierto")).toHaveLength(0);
});
