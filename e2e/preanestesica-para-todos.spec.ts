import { expect, test, type Page } from "@playwright/test";
import { clienteDePruebas, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import {
  entrarComoResidente,
  estanciaDe,
  irAlCensoTrasIngresar,
  nssFicticio,
  pendientesDe,
  sembrarCensoIngreso,
  estudioDeImagen,
} from "./apoyo/censo";

/**
 * Valoración preanestésica para todos (Ángel, 5 dic; 0598), contra el Supabase local con datos
 * ficticios. En «¿Qué estudios ya tiene?» (con protocolo) hay una casilla «Valoración
 * preanestésica (VPA)» junto al electrocardiograma y la tele de tórax:
 *   · sin marcarla, el paciente nace con la VPA pendiente (también el joven sano, sin VPO);
 *   · marcada, se pregunta su resultado y nace hecha (o, «No apto», con su porqué);
 *   · al mayor de 45 la VPO también es casilla: sin «¿Ya tiene valoraciones?» aparte.
 * Sin dependencia de la hora del día.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 120_000 });
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

/** De urgencias, con protocolo y sin laboratorios, hasta «¿Qué estudios ya tiene?». */
async function hastaEstudios(page: Page, agregado: string, nombre: string) {
  const nss = nssFicticio();
  await page.goto("/censo/ingresar?via=urgencias");
  await page.waitForLoadState("load");
  await embudo(page).getByLabel("NSS").fill(nss);
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill(agregado);
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill(nombre);
  await opcion(page, "Continuar").click();
  await opcion(page, /Fractura de la epífisis inferior del radio/).click();
  await embudo(page)
    .getByLabel("Complemento diagnóstico")
    .fill("Fractura de radio distal izquierdo");
  await opcion(page, "Continuar").click();
  await estudioDeImagen(page, "sin_estudio");
  await opcion(page, /^Espera cama en urgencias/).click();
  await opcion(page, /^Acaba de llegar/).click();
  await opcion(page, /No, ninguna/).click();
  await opcion(page, /Sin alergias conocidas/).click();
  await opcion(page, /No toma/).click();
  await opcion(page, /^Sí, se va a operar/).click();
  await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
  await opcion(page, /^No requiere material/).click();
  await opcion(page, /^No, pedirlos/).click();
  await expect(pregunta(page)).toHaveText("¿Qué estudios ya tiene?");
  return nss;
}

async function valoracionesDe(estanciaId: string) {
  const { data } = await clienteDePruebas()
    .from("valoraciones")
    .select("tipo, resultado, nota")
    .eq("estancia_id", estanciaId)
    .is("anulado_en", null);
  return data ?? [];
}

async function ingresar(page: Page, nss: string, unidadId: string) {
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);
  return (await estanciaDe(nss, unidadId))!.estancias![0] as { id: string; estado: string };
}

test("joven sano: la casilla de la VPA está; sin marcarla nace pendiente (y sin VPO)", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = await hastaEstudios(page, "1M2001OR", `Paciente Prueba VPA Joven ${s.sufijo}`);
  await expect(opcion(page, /Valoración preanestésica \(VPA\)/)).toBeVisible();
  // 25 años sin crónicas: la VPO no la pide la regla, ni como casilla.
  await expect(actual(page).getByRole("button", { name: /Valoración preoperatoria/ })).toHaveCount(
    0,
  );
  await expect(opcion(page, /Ninguno todavía/)).toContainText("VPA quedan pendientes");
  await opcion(page, /^Electrocardiograma/).click();
  await opcion(page, "Listo").click();
  // No se pregunta nada más de valoraciones: directo al resumen, con la VPA pendiente.
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).locator("#s-vpa")).toContainText("Pendiente");
  await expect(actual(page).locator("#s-vpo")).toHaveCount(0);
  await expect(
    actual(page)
      .getByText(/valoración preanestésica/i)
      .first(),
  ).toBeVisible();
  const e = await ingresar(page, nss, s.unidadId);
  const tipos = (await pendientesDe(e.id)).map((x) => x.tipo);
  expect(tipos).toContain("vpa");
  expect(tipos).not.toContain("vpo");
  expect(tipos).not.toContain("ecg");
  expect(await valoracionesDe(e.id)).toEqual([]);
});

test("marcada: se anota el resultado y nace hecha; «No apto» con su porqué la deja abierta", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = await hastaEstudios(page, "1F2000OR", `Paciente Prueba VPA Hecha ${s.sufijo}`);
  await opcion(page, /Valoración preanestésica \(VPA\)/).click();
  await opcion(page, "Listo").click();
  await expect(pregunta(page)).toHaveText("Valoración preanestésica (VPA)");
  await opcion(page, /^Apto$/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).locator("#s-vpa")).toContainText("Apto");
  const e = await ingresar(page, nss, s.unidadId);
  expect((await pendientesDe(e.id)).map((x) => x.tipo)).not.toContain("vpa");
  expect(await valoracionesDe(e.id)).toEqual([{ tipo: "vpa", resultado: "apto", nota: null }]);

  // Otro joven: «No apto» con su motivo. Detiene la programación (rojo) y la VPA sigue abierta.
  const nss2 = await hastaEstudios(page, "1M2002OR", `Paciente Prueba VPA No Apto ${s.sufijo}`);
  await opcion(page, /Valoración preanestésica \(VPA\)/).click();
  await opcion(page, "Listo").click();
  await opcion(page, /^No apto/).click();
  await expect(pregunta(page)).toHaveText("¿Por qué no fue apto?");
  await embudo(page).getByLabel("Motivo del no apto").fill("Vía aérea difícil");
  await opcion(page, "Listo").click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).locator("#s-vpa")).toContainText("Vía aérea difícil");
  const e2 = await ingresar(page, nss2, s.unidadId);
  expect(await valoracionesDe(e2.id)).toEqual([
    { tipo: "vpa", resultado: "no_apto", nota: "Vía aérea difícil" },
  ]);
  expect((await pendientesDe(e2.id)).map((x) => x.tipo)).toContain("vpa");
  expect(e2.estado).toBe("recien_ingresado");
});

test("mayor de 45: VPO y VPA son casillas; la no marcada nace pendiente", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  await entrarComoResidente(page, s);
  const nss = await hastaEstudios(page, "1M1960OR", `Paciente Prueba VPA Mayor ${s.sufijo}`);
  await expect(opcion(page, /Valoración preoperatoria \(VPO\)/)).toBeVisible();
  await opcion(page, /Valoración preoperatoria \(VPO\)/).click();
  await opcion(page, "Listo").click();
  await expect(pregunta(page)).toHaveText("Valoración preoperatoria (VPO)");
  await opcion(page, /^Apto$/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(actual(page).locator("#s-vpo")).toContainText("Apto");
  await expect(actual(page).locator("#s-vpa")).toContainText("Pendiente");
  const e = await ingresar(page, nss, s.unidadId);
  const tipos = (await pendientesDe(e.id)).map((x) => x.tipo);
  expect(tipos).toContain("vpa");
  expect(tipos).not.toContain("vpo");
  expect(await valoracionesDe(e.id)).toEqual([{ tipo: "vpo", resultado: "apto", nota: null }]);
});
