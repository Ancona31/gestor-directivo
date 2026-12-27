import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { puntoDe } from "./apoyo/dedos";
import { clienteDePruebas, haySupabase, ipDePrueba, motivoSinSupabase } from "./apoyo/supabase";
import {
  entrarComoResidente,
  estanciaDe,
  estudioDeImagen,
  FOTO_ESTUDIO,
  irAlCensoTrasIngresar,
  materialSiLoPide,
  nssFicticio,
  sembrarCensoIngreso,
  type ServicioCenso,
} from "./apoyo/censo";
import { pasoRecorte, usarRecorte } from "./apoyo/recorte";
import { esperarHidratacion, esperarTarjetaVisible } from "./apoyo/reposo";
import { resultadoFicticio } from "./apoyo/salidas";
import { tarjetaPaciente } from "./apoyo/tarjeta";

/**
 * Fotos del estudio de imagen (1129), contra el Supabase local con datos ficticios, a 390 px.
 * Ingreso: el paso obligatorio «Fotos del estudio de la lesión» justo después del diagnóstico.
 *   · AP y lateral: «Estudio de imagen» (rx_lesion) resuelto con sus dos fotos (vista ap/lateral).
 *   · solo AP: también se resuelve; la lateral no deja pendiente.
 *   · sin estudio: el pendiente queda abierto (también sin protocolo) con su motivo.
 *   · no aplica: sin pendiente de imagen.
 * Tarjeta: la lesión con AP y lateral junto al resultado posquirúrgico, «AP / Lateral» (AP con AP,
 *   lateral con lateral) y el antes y después.
 * Recorte (Ángel, 18 dic: «estudios con marco recto», parejo en todos lados): bajo cada foto de las
 *   ranuras hay «Recortar», que abre el recorte en el marco recto; sin tocarlo se guarda completa.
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
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");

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
  // El toque avanza a los 170 ms y, mientras, el embudo está ocupado: «Ir al resumen» antes de
  // que llegue la siguiente pregunta no hace nada (como en espera-cama.spec).
  await expect(pregunta(page)).not.toHaveText("¿Desde qué hora está en urgencias?");
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await materialSiLoPide(page);
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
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

test("ingreso: «Recortar» bajo la foto abre el marco recto; la recortada y la completa se guardan", async ({
  page,
}) => {
  const nss = await hastaLasFotos(page, `Paciente Prueba Foto Recorte ${s.sufijo}`);
  const actual = page.locator('[data-paso="imagenLesion"]:not([data-saliente])');
  await expect(actual.locator("[data-pregunta]")).toHaveText("Fotos del estudio de la lesión", {
    timeout: 15_000,
  });
  // Antes de la foto no hay nada que recortar.
  await expect(actual.locator("[data-recortar-ranura]")).toHaveCount(0);
  for (const v of ["ap", "lateral"]) {
    const elegir = page.waitForEvent("filechooser");
    await actual.locator(`#lesion-${v}`).click();
    await (await elegir).setFiles(FOTO_ESTUDIO);
    await expect(actual.locator(`#lesion-${v}`)).toHaveAccessibleName(/Repetir foto/, {
      timeout: 15_000,
    });
  }
  // Las dos se guardan completas por omisión; «Recortar» bajo cada una (cero toques si no se usa).
  await expect(actual.locator("[data-recortada]")).toHaveCount(0);
  const recortarAp = actual.getByRole("button", { name: "Recortar · AP" });
  await expect(recortarAp).toBeVisible();
  await expect(actual.getByRole("button", { name: "Recortar · Lateral" })).toBeVisible();

  // «Recortar» en la AP: el mismo recorte que «Agregar estudio», en el marco recto.
  await esperarHidratacion(recortarAp);
  await recortarAp.click();
  const paso = pasoRecorte(page);
  await expect(paso).toHaveAttribute("data-modo-recorte", "marco", { timeout: 20_000 });
  await expect(paso.getByRole("heading", { name: "Recortar el estudio" })).toBeVisible();
  await expect(paso.locator("[data-marco]")).toBeVisible({ timeout: 20_000 });
  await expect(paso.locator("[data-esquina]")).toHaveCount(0);
  await usarRecorte(page);
  // La AP queda recortada en su ranura; la lateral, completa.
  await expect(actual.locator("#lesion-ap")).toHaveAttribute("data-recortada", "", {
    timeout: 15_000,
  });
  await expect(actual.locator("#lesion-ap")).toHaveAccessibleName(/^AP · Repetir foto/);
  await expect(actual.locator("#lesion-lateral")).not.toHaveAttribute("data-recortada", "");

  // «Cancelar» en el recorte no cambia nada.
  const recortarLat = actual.getByRole("button", { name: "Recortar · Lateral" });
  await esperarHidratacion(recortarLat);
  await recortarLat.click();
  await expect(paso).toHaveAttribute("data-modo-recorte", "marco", { timeout: 20_000 });
  await paso.getByRole("button", { name: "Cancelar" }).click();
  await expect(paso).toHaveCount(0, { timeout: 20_000 });
  await expect(actual.locator("#lesion-lateral")).not.toHaveAttribute("data-recortada", "");

  await actual.locator("#f-ok").click();
  await expect(
    page.locator('[data-paso="imagenLesion"]:not([data-saliente]) [data-pregunta]'),
  ).toHaveCount(0, { timeout: 15_000 });
  await terminar(page);
  // Igual que sin recortar: el estudio se cierra con sus dos fotos, una por vista.
  const { pend, fotos } = await estudiosDe(nss);
  expect(pend).toHaveLength(1);
  expect(pend[0].estado).toBe("resuelto");
  expect(fotos.map((f) => f.vista).sort()).toEqual(["ap", "lateral"]);
  expect(fotos.every((f) => f.pendiente_id === pend[0].id)).toBe(true);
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

test("tarjeta: la lesión con AP y lateral junto al resultado posquirúrgico, y el antes y después", async ({
  page,
}) => {
  const nombre = `Paciente Prueba Placas ${s.sufijo}`;
  await hastaLasFotos(page, nombre);
  await estudioDeImagen(page, "ap_lateral");
  await terminar(page);
  // «Ir al censo» abre la tarjeta del paciente recién ingresado.
  const estanciaId = new URL(page.url()).searchParams.get("paciente")!;
  // El resultado posquirúrgico con AP y lateral, como lo deja el cierre de Quirófano (foto ficticia).
  // Ese «celular» del residente nace con un enlace nuevo, y un enlace nuevo revoca el anterior
  // con sus sesiones (0004, revocar_sesiones): el navegador vuelve a entrar con el suyo.
  await resultadoFicticio(s, estanciaId, readFileSync(FOTO_ESTUDIO));
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);

  const t = tarjetaPaciente(page, nombre);
  await expect(t).toBeVisible({ timeout: 20_000 });
  await esperarTarjetaVisible(page);
  const placas = t.locator("[data-placas-tarjeta]");
  // Con vista: «AP / Lateral»; por omisión, la AP de la lesión con la AP del resultado.
  const vistas = placas.locator("[data-vista-placa]");
  await expect(vistas.locator("[data-segmento]")).toHaveText(["AP", "Lateral"], {
    timeout: 20_000,
  });
  await expect(placas.locator('[data-placa="lesion"]')).toHaveAccessibleName(/^Lesión · AP · /);
  await expect(placas.locator('[data-placa="control"]')).toHaveAccessibleName(
    /^Resultado posquirúrgico · AP · /,
  );
  // Ambas proyecciones: no se ofrece agregar ninguna.
  await expect(
    placas.locator('[data-agregar-proyeccion="ap"], [data-agregar-proyeccion="lateral"]'),
  ).toHaveCount(0);

  // Lateral con lateral.
  const lateral = vistas.locator('[data-segmento="lateral"]');
  await esperarHidratacion(lateral);
  await lateral.click();
  await expect(lateral).toHaveAttribute("aria-pressed", "true");
  await expect(placas.locator('[data-placa="lesion"]')).toHaveAccessibleName(
    /^Lesión · Lateral · /,
  );
  await expect(placas.locator('[data-placa="control"]')).toHaveAccessibleName(
    /^Resultado posquirúrgico · Lateral · /,
  );

  // El antes y después se abre sobre la tarjeta, en la vista elegida.
  const abrir = placas.locator("[data-abrir-comparativa]");
  await expect(abrir).toHaveText(/Antes \/ después/);
  await abrir.click();
  const comparativa = page.getByRole("dialog", { name: "Antes y después", exact: true });
  await expect(comparativa).toBeVisible();
  await expect(
    comparativa.getByRole("group", { name: "Vista o foto" }).locator('[aria-pressed="true"]'),
  ).toHaveText("Lateral");
  await expect(comparativa.getByText(/Resultado/).first()).toBeVisible();
  // Zoom (pedido 91): en el deslizador, lado a lado y alternar, las dos fotos se mueven juntas.
  const porcentaje = comparativa.locator("[data-porcentaje-zoom]");
  const fotos = comparativa.locator("img[data-foto-comparativa]");
  await expect(fotos).toHaveCount(2, { timeout: 20_000 });
  const manija = comparativa.getByRole("slider");
  await manija.press("ArrowRight");
  await expect(manija).toHaveAttribute("aria-valuenow", "54");
  const m = await puntoDe(manija);
  await page.mouse.move(m.x, m.y);
  await page.mouse.down();
  await page.mouse.move(m.x - 80, m.y, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => Number(await manija.getAttribute("aria-valuenow")))
    .toBeLessThan(40);
  await expect(porcentaje).toHaveText("100 %");
  for (const modo of ["deslizador", "lado", "alternar"]) {
    await comparativa.locator(`[data-segmento="${modo}"]`).click();
    await expect(porcentaje).toHaveText("100 %");
    await expect(fotos).toHaveCount(2);
    await comparativa.getByRole("button", { name: "Acercar" }).click();
    await expect(porcentaje).toHaveText("150 %");
    await page.waitForTimeout(500);
    const como = await fotos.evaluateAll((l) => l.map((i) => i.parentElement!.style.transform));
    expect(como[0]).toMatch(/scale\(1\.5/);
    expect(como[1]).toBe(como[0]);
  }
  // Alternar: un toque cambia; dos amplían o regresan y no cambian de foto.
  const alternar = comparativa.locator("[data-alternar-comparativa]");
  const a = await puntoDe(alternar);
  await page.mouse.click(a.x, a.y);
  await expect(alternar).toHaveAttribute("data-alternar-comparativa", "despues");
  await page.mouse.dblclick(a.x, a.y);
  await expect(porcentaje).toHaveText("100 %");
  await page.waitForTimeout(500);
  await expect(alternar).toHaveAttribute("data-alternar-comparativa", "despues");
  await page.keyboard.press("Escape");
  await expect(comparativa).toBeHidden();
  await expect(t).toBeVisible();
});

test("tarjeta: con solo AP, «Agregar Lateral» la sube al mismo estudio sin dejar pendiente", async ({
  page,
}) => {
  // El nombre no lleva el texto de ningún botón ni hoja: la tarjeta es un diálogo con ese nombre.
  const nombre = `Paciente Prueba Solo Ap ${s.sufijo}`;
  const nss = await hastaLasFotos(page, nombre);
  await estudioDeImagen(page, "ap");
  await terminar(page);

  const t = tarjetaPaciente(page, nombre);
  await expect(t).toBeVisible({ timeout: 20_000 });
  await esperarTarjetaVisible(page);
  const placas = t.locator("[data-placas-tarjeta]");
  await expect(placas.locator('[data-placa="lesion"]')).toHaveAccessibleName(/^Lesión · AP · /, {
    timeout: 20_000,
  });
  // Una sola proyección es válida: se ofrece la que falta.
  const agregar = placas.locator('[data-agregar-proyeccion="lateral"]');
  await expect(agregar).toHaveText("Agregar Lateral");
  await esperarHidratacion(agregar);
  await agregar.click();
  const hoja = page.getByRole("dialog", { name: "Agregar Lateral", exact: true });
  await expect(hoja).toBeVisible();
  const elegir = page.waitForEvent("filechooser");
  await hoja.locator("#tarjeta-lateral").click();
  await (await elegir).setFiles(FOTO_ESTUDIO);
  await expect(hoja.locator("#tarjeta-lateral")).toHaveAccessibleName(/Repetir foto/, {
    timeout: 15_000,
  });
  await hoja.locator("[data-guardar-estudio]").click();
  await expect(hoja).toBeHidden({ timeout: 20_000 });

  // Ya hay AP y lateral en la tarjeta, y nada que agregar.
  await expect(placas.locator("[data-vista-placa] [data-segmento]")).toHaveText(["AP", "Lateral"], {
    timeout: 20_000,
  });
  await expect(placas.locator('[data-agregar-proyeccion="lateral"]')).toHaveCount(0);
  // En la base: el mismo estudio, cerrado, con las dos vistas; ningún pendiente nuevo.
  const { pend, fotos } = await estudiosDe(nss);
  expect(pend.map((p) => p.estado)).toEqual(["resuelto"]);
  expect(fotos.map((f) => f.vista).sort()).toEqual(["ap", "lateral"]);
  expect(fotos.every((f) => f.pendiente_id === pend[0].id)).toBe(true);
});
