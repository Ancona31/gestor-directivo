import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";
import { esperarHidratacion } from "./apoyo/reposo";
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
 *   · Desde 1137 el código es obligatorio al ingresar (ya no hay "Después") y el complemento no
 *     puede ser solo su nombre oficial. Un paciente de antes sin código conserva el pendiente
 *     "Anotar código CIE-10".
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

test("código obligatorio: sin él no se avanza; el de antes sin código conserva su pendiente y se corrige en la ficha", async ({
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
  await esperarHidratacion(page.getByRole("button", { name: /Tomar foto de la cartilla/ }));
  toques++;
  const elegir = page.waitForEvent("filechooser");
  await toca(page.getByRole("button", { name: /Tomar foto de la cartilla/ }));
  await (await elegir).setFiles(`${FIXTURES}/cartilla-p1-limpia.jpg`);
  await expect(pregunta(page)).toHaveText("Revisa lo que se leyó", { timeout: 30_000 });
  await toca(opcion(page, "Sí, están correctos"));
  await expect(pregunta(page)).toHaveText("¿Cuál es el diagnóstico?");
  // 1137: el código es obligatorio; ya no hay «Después» ni «Ir al resumen» sin él.
  await expect(actual(page).getByRole("button", { name: "Después" })).toHaveCount(0);
  await expect(embudo(page).getByRole("button", { name: /Ir al resumen/ })).toHaveCount(0);
  await toca(opcion(page, /Fractura de la epífisis inferior del radio/));
  await expect(pregunta(page)).toHaveText("Complemento diagnóstico");
  // El complemento no puede ser solo el nombre del código: avisa y no deja seguir.
  const campo = embudo(page).getByLabel("Complemento diagnóstico");
  await campo.fill("Fractura de la epífisis inferior del radio");
  await expect(embudo(page).locator('[data-falta="complemento-diagnostico"]')).toBeVisible();
  await expect(opcion(page, "Continuar")).toBeDisabled();
  await campo.fill("Fractura de radio distal derecho");
  await expect(embudo(page).locator('[data-falta="complemento-diagnostico"]')).toHaveCount(0);
  await captura(page, "390-ingreso-complemento");
  await toca(opcion(page, "Continuar"));
  await estudioDeImagen(page);
  // Dice "derecho": el lado no se pregunta.
  await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
  await toca(embudo(page).getByRole("button", { name: /Ir al resumen/ }));
  // Queda para cirugía: antes del resumen, el Sí/No del material (0968), un toque.
  await expect(pregunta(page)).toHaveText("¿Requiere material de osteosíntesis?");
  await toca(opcion(page, /^No requiere material/));
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await expect(embudo(page).locator("#s-dx")).toContainText(
    "S52.5 - Fractura de radio distal derecho",
  );
  await expect(embudo(page).locator("#s-cie")).toContainText("S52.5");
  await expect(embudo(page).getByText("Anotar código CIE-10")).toHaveCount(0);
  await captura(page, "390-ingreso-resumen");
  await toca(opcion(page, "Ingresar al censo"));
  await expect(
    page.locator("[data-prueba=resultado-ingreso]").locator("xpath=../.."),
  ).toContainText("S52.5 - Fractura de radio distal derecho", { timeout: 15_000 });
  await captura(page, "390-ingreso-hecho");
  await irAlCensoTrasIngresar(page);
  // Igual que urgencias con código: el código ocupa el toque que antes ocupaba «Después».
  expect(toques, "toques").toBeLessThanOrEqual(9);

  const e = (await estanciaDe("9900000012", s.unidadId))?.estancias?.[0];
  expect(e?.diagnostico_cie10).toBe("S52.5");
  expect(e?.diagnostico_texto).toBe("Fractura de radio distal derecho");
  expect((await pendientesDe(e!.id)).map((x) => x.tipo)).not.toContain("codigo_cie10");

  // Paciente de antes de 1137 (sin código): se le quita como dueño de la base; conserva su
  // pendiente "Anotar código CIE-10" y se corrige en la ficha.
  psql(`update public.estancias set diagnostico_cie10 = null, lado = null where id = '${e!.id}';
        select app.sincronizar_pendientes_diagnostico('${e!.id}');`);
  expect((await pendientesDe(e!.id)).map((x) => x.tipo)).toContain("codigo_cie10");
  // Se recarga la ficha abierta (/censo?paciente=…) para leer el pendiente nuevo.
  await page.reload();
  // Ficha: el pendiente abre "Diagnóstico" (no se palomea).
  const corregir = page.getByRole("button", { name: "Corregir: Anotar código CIE-10" });
  await expect(corregir).toBeVisible({ timeout: 15_000 });
  await esperarHidratacion(corregir);
  await corregir.click();
  const modal = page.getByRole("dialog", { name: "Diagnóstico" });
  await expect(modal.getByLabel("Complemento diagnóstico")).toHaveValue(
    "Fractura de radio distal derecho",
  );
  // Sin código no se guarda.
  await expect(modal.getByRole("button", { name: "Guardar" })).toBeDisabled();
  await modal.getByLabel("Código CIE-10").fill("S52.0");
  await modal.getByRole("button", { name: /^S52\.0 / }).click();
  // El complemento dice "derecho": el lado ya viene marcado.
  await expect(
    modal.getByText("En el censo: S52.0 - Fractura de radio distal derecho"),
  ).toBeVisible();
  await captura(page, "390-ficha-corregir");
  await modal.getByRole("button", { name: "Guardar" }).click();
  await expect(modal).toBeHidden();
  const linea = page.locator("[data-diagnostico]").first();
  await expect(linea).toHaveText("S52.0 - Fractura de radio distal derecho");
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
  await expect(celda).toHaveText("S52.0 - Fractura de radio distal derecho");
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
