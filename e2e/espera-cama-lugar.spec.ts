import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { abrirSeccion } from "./apoyo/secciones";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";
import {
  entrarComoResidente,
  estanciaDe,
  irAlCensoTrasIngresar,
  prepararCirugia,
  sembrarCensoIngreso,
  estudioDeImagen,
} from "./apoyo/censo";
import { camasDelCatalogo, pacienteEn } from "./apoyo/salidas";

/**
 * «Espera cama» con su lugar (k1-espera-cama, 0410; decisiones del 3 dic, puntos 4–9), contra el
 * Supabase local:
 *   · ingreso posquirúrgico: en el paso de la cama, «Espera cama en recuperación» va primero (el
 *     de fábrica) y pregunta «¿Desde qué hora está en recuperación?»; queda en recuperación, sin
 *     «llegada a urgencias»;
 *   · censo: al ordenar por cama, los que esperan van hasta abajo (ascendente y descendente); la
 *     celda dice «URG» / «REC»;
 *   · Resumen de piso: «Requiere atención» con «Asignar cama» a la vista en cada paciente (también
 *     recuperación) y la cifra separada «1 en urgencias · 1 en recuperación»;
 *   · la ficha dice «Espera cama · Recuperación» con «Asignar cama».
 * Capturas (390 y 1280) en docs/capturas/k1-espera-cama/ solo con CAPTURAS_K1=1.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CAPTURAS_K1 === "1";
const RAIZ = resolve("docs/capturas/k1-espera-cama");
async function captura(page: Page, nombre: string) {
  if (!CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();

const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error("id inválido");
  return x;
};
/** La espera abierta, como dueño: lugar, detalle, origen. */
function abierta(estanciaId: string) {
  return JSON.parse(
    psql(`select coalesce((select row_to_json(x) from (
            select lugar, detalle, origen from public.esperas_de_cama
             where estancia_id = '${uuid(estanciaId)}' and hasta is null) x)::text, 'null')`),
  ) as { lugar: string; detalle: string | null; origen: string } | null;
}
/** Lleva hacia atrás el inicio y fija el lugar de la espera abierta, como dueño. */
function esperaEn(estanciaId: string, lugar: "urgencias" | "recuperacion", horas: number) {
  psql(`update public.esperas_de_cama set desde = now() - interval '${Number(horas)} hours',
               lugar = '${lugar === "recuperacion" ? "recuperacion" : "urgencias"}'
         where estancia_id = '${uuid(estanciaId)}' and hasta is null`);
}

for (const ancho of [390, 1280] as const) {
  test(`ingreso posquirúrgico (${ancho}): «Espera cama en recuperación» primero y su hora`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: ancho === 390 ? 844 : 860 });
    const s = await sembrarCensoIngreso();
    await camasDelCatalogo(s, ["101"]);
    const cx = await prepararCirugia(s);
    await entrarComoResidente(page, s);

    // Urgencias: lo de siempre va primero (captura del paso de la cama).
    if (CAPTURAS) {
      await page.goto("/censo/ingresar?via=urgencias");
      await page.waitForLoadState("load");
      await embudo(page).getByLabel("NSS").fill("9912345678");
      await opcion(page, "Continuar").click();
      await embudo(page).getByLabel("Agregado").fill("1M1980OR");
      await opcion(page, "Continuar").click();
      await page.getByLabel("Nombre completo").fill("Paciente Prueba Captura");
      await opcion(page, "Continuar").click();
      await opcion(page, /Fractura de la epífisis inferior del radio/).click();
      await embudo(page).getByLabel("Complemento diagnóstico").fill("Fractura de radio distal");
      await opcion(page, "Continuar").click();
      await opcion(page, /Izquierdo/).click();
      await estudioDeImagen(page);
      await expect(pregunta(page)).toHaveText("¿En qué cama queda?");
      await actual(page).locator("#o-cama-espera").scrollIntoViewIfNeeded();
      await captura(page, `${ancho}-01-cama-urgencias`);
      await opcion(page, /^Espera cama en urgencias/).click();
      await expect(pregunta(page)).toHaveText("¿Desde qué hora está en urgencias?");
      await actual(page).getByRole("button", { name: "Camilla", exact: true }).click();
      await embudo(page).getByLabel("Número de camilla (opcional)").fill("4");
      await captura(page, `${ancho}-02-hora-urgencias`);
    }

    await page.goto("/censo/ingresar?via=posquirurgico");
    await page.waitForLoadState("load");
    await opcion(page, new RegExp(cx.nombre)).click();
    await estudioDeImagen(page);
    await estudioDeImagen(page, "en_espera", "resultado");
    await expect(pregunta(page)).toHaveText("¿En qué cama queda?", { timeout: 20_000 });
    // Posquirúrgico: recuperación primero (punto 9).
    const primera = actual(page).locator("#o-cama-espera");
    await expect(primera).toHaveAttribute("data-lugar-espera", "recuperacion");
    await expect(primera).toContainText("Espera cama en recuperación");
    await primera.scrollIntoViewIfNeeded();
    await captura(page, `${ancho}-03-cama-posquirurgico`);
    await primera.click();
    await expect(pregunta(page)).toHaveText("¿Desde qué hora está en recuperación?");
    await captura(page, `${ancho}-04-hora-recuperacion`);
    await opcion(page, /^Acaba de llegar/).click();
    await expect(pregunta(page)).toHaveText("¿Fue cirugía mayor?");
    await opcion(page, /Sí, cirugía mayor/).click();
    await opcion(page, "Pedir Hb posquirúrgica").click();
    await opcion(page, /^Ninguno/).click();
    await opcion(page, /^Prealta/).click();
    await expect(pregunta(page)).toHaveText("Revisa y confirma");
    await expect(embudo(page).locator("#s-cama")).toContainText("Espera cama · Recuperación");
    await opcion(page, "Ingresar al censo").click();
    await irAlCensoTrasIngresar(page);
    const e = (await estanciaDe(cx.nss, s.unidadId))!.estancias!.find((x) => !x.egreso_en)!;
    await expect.poll(() => abierta(e.id)?.lugar).toBe("recuperacion");
    // Misma espera del ingreso (corrección en el mismo tramo), sin llegada a urgencias.
    expect(abierta(e.id)).toMatchObject({ origen: "ingreso", detalle: null });
    expect(
      psql(`select coalesce(app.llegada_urgencias(e)::text, 'null') from public.estancias e
             where e.id = '${uuid(e.id)}'`),
    ).toBe("null");
  });
}

test("censo por cama: los que esperan van hasta abajo; Resumen de piso con «Asignar cama» y la cifra por lugar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  const s = await sembrarCensoIngreso();
  await camasDelCatalogo(s, ["101", "102", "103"]);
  const urg = `Paciente Prueba Espera Urg ${s.sufijo}`;
  const rec = `Paciente Prueba Espera Rec ${s.sufijo}`;
  const a = await pacienteEn(s, { nombre: urg });
  const b = await pacienteEn(s, { nombre: rec });
  await pacienteEn(s, { nombre: `Paciente Prueba Cama Dos ${s.sufijo}`, cama: "102" });
  await pacienteEn(s, { nombre: `Paciente Prueba Cama Diez ${s.sufijo}`, cama: "101" });
  esperaEn(a.estanciaId, "urgencias", 19);
  esperaEn(b.estanciaId, "recuperacion", 10);
  await entrarComoResidente(page, s);

  // Censo (escritorio), «Mi vista»: ordenar por cama, ascendente y descendente.
  await page.goto("/censo");
  await page.waitForLoadState("load");
  await page
    .locator("label:visible")
    .filter({ hasText: /^Mi vista$/ })
    .click();
  const encabezado = page.getByRole("columnheader", { name: /^Cama/ }).first();
  await expect(encabezado).toBeVisible({ timeout: 20_000 });
  const orden = async () =>
    (await page.locator("[role=row]:visible, tr:visible").allTextContents())
      .map((t) =>
        t.includes(urg) ? "urg" : t.includes(rec) ? "rec" : /Cama (Dos|Diez)/.exec(t)?.[1],
      )
      .filter(Boolean);
  await encabezado.click();
  await expect(encabezado).toHaveAttribute("aria-sort", "ascending");
  await expect.poll(orden).toEqual(["Diez", "Dos", "urg", "rec"]);
  await expect(page.locator("[data-celda-espera][data-lugar=recuperacion]:visible")).toContainText(
    "REC",
  );
  await captura(page, "1280-05-censo-cama-ascendente");
  // Dos clics seguidos serían doble clic (colapsa la columna): se espera a que pase su ventana.
  await page.waitForTimeout(900);
  await encabezado.click();
  await expect(encabezado).toHaveAttribute("aria-sort", "descending");
  // Al revés, los que esperan siguen hasta abajo.
  await expect.poll(orden).toEqual(["Dos", "Diez", "urg", "rec"]);

  // Resumen de piso: «Requiere atención» con «Asignar cama» en cada uno, y la cifra por lugar.
  for (const ancho of [1280, 390] as const) {
    await page.setViewportSize({ width: ancho, height: ancho === 390 ? 844 : 860 });
    await page.goto("/hoy");
    await page.waitForLoadState("load");
    await abrirSeccion(page, "atencion");
    const renglon = page.locator('[data-atencion="espera"]');
    await expect(renglon).toContainText("2 esperando cama más de 8 h", { timeout: 20_000 });
    await expect(renglon).toContainText("1 en urgencias · 1 en recuperación");
    await expect(renglon.getByRole("link", { name: `Asignar cama: ${urg}` })).toBeVisible();
    await expect(renglon.getByRole("link", { name: `Asignar cama: ${rec}` })).toBeVisible();
    await expect(renglon).toContainText("REC");
    const piso = page.locator('[data-seccion="piso"]');
    await expect(piso.getByRole("button", { name: "1 en urgencias" })).toBeVisible();
    await expect(piso.getByRole("button", { name: "1 en recuperación" })).toBeVisible();
    await renglon.scrollIntoViewIfNeeded();
    await captura(page, `${ancho}-06-requiere-atencion`);
  }
  // «Asignar cama» lleva al cambio de cama de siempre.
  await page
    .locator('[data-atencion="espera"]')
    .getByRole("link", { name: `Asignar cama: ${rec}` })
    .click();
  await expect(pregunta(page)).toHaveText("¿A qué cama?", { timeout: 20_000 });

  // La ficha: «Espera cama · Recuperación» y «Asignar cama» a la vista.
  await page.goto(`/censo?paciente=${b.estanciaId}`);
  await page.waitForLoadState("load");
  const tarjeta = page.locator("[data-tarjeta-espera]:visible");
  await expect(tarjeta).toContainText("Espera cama · Recuperación", { timeout: 20_000 });
  await expect(tarjeta.getByRole("link", { name: `Asignar cama: ${rec}` })).toBeVisible();
  await captura(page, "390-07-ficha-recuperacion");
});
