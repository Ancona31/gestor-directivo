import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { crearEnlacePersona, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import {
  entrarComoResidente,
  estanciaDe,
  irAlCensoTrasIngresar,
  pendientesDe,
  sembrarCensoIngreso,
  estudioDeImagen,
} from "./apoyo/censo";

/**
 * Diagnóstico en dos partes (decisión del 30-nov): código CIE-10 más complemento diagnóstico.
 *   · El código se puede dejar para "Después": el complemento basta para ingresar y queda el
 *     pendiente "Anotar código CIE-10".
 *   · En la ficha se corrige (código y complemento) y en el censo sale "CÓDIGO - Complemento".
 * Capturas (docs/capturas/f1-complemento-dx/) solo con CAPTURAS_COMPLEMENTO=1.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);

const FIXTURES = "src/lib/cartilla/__fixtures__";
const CAPTURAS = !!process.env.CAPTURAS_COMPLEMENTO;
const DIR = resolve("docs/capturas/f1-complemento-dx");
/** Servicio de la semilla (supabase/seed/semilla.sql). */
const SERVICIO_SEMILLA = "5e3d0000-0000-4000-8000-000000000101";

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, nombre: string | RegExp) =>
  actual(page).getByRole("button", { name: nombre }).first();

async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(DIR, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${DIR}/${nombre}.png` });
}

test("código para después: con el complemento ingresa, queda el pendiente y se corrige en la ficha", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  await page.setViewportSize({ width: 390, height: 844 });
  await entrarComoResidente(page, s);
  let toques = 0;
  const toca = async (l: ReturnType<typeof opcion>) => {
    await expect(l).toBeEnabled();
    await l.click();
    toques++;
  };

  await page.goto("/censo/ingresar?via=urgencias");
  toques++;
  const elegir = page.waitForEvent("filechooser");
  await toca(page.getByRole("button", { name: /Tomar foto de la cartilla/ }));
  await (await elegir).setFiles(`${FIXTURES}/cartilla-p1-limpia.jpg`);
  await expect(pregunta(page)).toHaveText("Revisa lo que se leyó", { timeout: 30_000 });
  await toca(opcion(page, "Sí, están correctos"));
  await expect(pregunta(page)).toHaveText("¿Cuál es el diagnóstico?");
  // Sin código por ahora: "Después".
  await toca(opcion(page, "Después"));
  await expect(pregunta(page)).toHaveText("Complemento diagnóstico");
  await embudo(page).getByLabel("Complemento diagnóstico").fill("Fractura de olécranon derecho");
  await captura(page, "390-ingreso-complemento");
  await toca(opcion(page, "Continuar"));
  await estudioDeImagen(page);
  // Sin código no hay lado que preguntar.
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  await toca(embudo(page).getByRole("button", { name: /Ir al resumen/ }));
  // Queda para cirugía: antes del resumen, el Sí/No del material (0968), un toque.
  await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
  await toca(opcion(page, /^No requiere material/));
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(embudo(page).locator("#s-dx")).toContainText("Fractura de olécranon derecho");
  await expect(embudo(page).locator("#s-cie")).toContainText("Después");
  await expect(embudo(page).getByText("Anotar código CIE-10")).toBeVisible();
  await captura(page, "390-ingreso-resumen");
  await toca(opcion(page, "Ingresar al censo"));
  // La pantalla final (título y su resumen) espera el toque y muestra el diagnóstico: sin
  // código, solo el complemento. "Ir al censo" no cuenta como toque, igual que en ingreso.spec.
  await expect(
    page.locator("[data-prueba=resultado-ingreso]").locator("xpath=../.."),
  ).toContainText("Fractura de olécranon derecho", { timeout: 15_000 });
  await captura(page, "390-ingreso-hecho");
  await irAlCensoTrasIngresar(page);
  // Igual que urgencias con código (9): el "Después" ocupa el toque del código.
  expect(toques, "toques").toBeLessThanOrEqual(9);

  const e = (await estanciaDe("9900000012", s.unidadId))?.estancias?.[0];
  expect(e?.diagnostico_cie10).toBeNull();
  expect(e?.diagnostico_texto).toBe("Fractura de olécranon derecho");
  expect((await pendientesDe(e!.id)).map((x) => x.tipo)).toContain("codigo_cie10");

  // Ficha: el pendiente abre "Diagnóstico" (no se palomea).
  const corregir = page.getByRole("button", { name: "Corregir: Anotar código CIE-10" });
  await expect(corregir).toBeVisible({ timeout: 15_000 });
  await corregir.click();
  const modal = page.getByRole("dialog", { name: "Diagnóstico" });
  await expect(modal.getByLabel("Complemento diagnóstico")).toHaveValue(
    "Fractura de olécranon derecho",
  );
  await modal.getByLabel("Código CIE-10").fill("S52.0");
  await modal.getByRole("button", { name: /^S52\.0 / }).click();
  // El complemento dice "derecho": el lado ya viene marcado.
  await expect(modal.getByText("En el censo: S52.0 - Fractura de olécranon derecho")).toBeVisible();
  await captura(page, "390-ficha-corregir");
  await modal.getByRole("button", { name: "Guardar" }).click();
  await expect(modal).toBeHidden();
  const linea = page.locator("[data-diagnostico]").first();
  await expect(linea).toHaveText("S52.0 - Fractura de olécranon derecho");
  // La descripción oficial no se muestra fuera del buscador.
  await expect(page.getByText("Fractura de la epífisis superior del cúbito")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Corregir: Anotar código CIE-10" })).toHaveCount(0);
  await captura(page, "390-ficha");

  const d = (await estanciaDe("9900000012", s.unidadId))?.estancias?.[0];
  expect(d?.diagnostico_cie10).toBe("S52.0");
  expect(d?.lado).toBe("derecho");
  expect((await pendientesDe(e!.id)).map((x) => x.tipo)).not.toContain("codigo_cie10");

  // Tabla del censo (escritorio): "CÓDIGO - Complemento".
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/censo");
  const region = page.getByRole("region", { name: "Pacientes del censo (datos de prueba)" });
  const celda = region.locator('td[data-columna="diagnostico"]').first();
  await expect(celda).toHaveText("S52.0 - Fractura de olécranon derecho");
  await captura(page, "1440-censo-tabla");
});

test("capturas con la semilla: censo y ficha con «CÓDIGO - Complemento»", async ({ page }) => {
  test.skip(!CAPTURAS, "Solo con CAPTURAS_COMPLEMENTO=1");
  execFileSync("bash", ["scripts/bd-semilla.sh", "supabase"], {
    env: { ...process.env, SUPABASE_BD_PUERTO: process.env.SUPABASE_BD_PUERTO ?? "54322" },
    stdio: "pipe",
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/e/${await crearEnlacePersona(SERVICIO_SEMILLA, "Residente Prueba Uno")}`);
  await expect(page).toHaveURL(/\/hoy$/);
  await page.goto("/censo");
  const region = page.getByRole("region", { name: "Pacientes del censo (datos de prueba)" });
  await expect(region.getByText(/S72\.0 - Fractura subcapital de cadera izquierda/)).toBeVisible();
  // Paciente "de antes" (sin complemento): el código y su descripción como respaldo.
  await expect(region.getByText(/S82\.6 - Fractura del maléolo externo derecho/)).toBeVisible();
  // Código para después: solo el complemento.
  await expect(region.getByText("Osteomielitis aguda de calcáneo izquierdo")).toBeVisible();
  await captura(page, "1440-censo-tabla-semilla");
  await region
    .getByText(/Fractura subcapital de cadera izquierda/)
    .first()
    .click();
  await expect(page.locator("[data-diagnostico]").first()).toHaveText(
    "S72.0 - Fractura subcapital de cadera izquierda, Garden IV",
  );
  await captura(page, "1440-ficha-semilla");
});
