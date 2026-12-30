import { randomInt } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  entrarComoResidente,
  estanciaDe,
  estudioDeImagen,
  irAlCensoTrasIngresar,
  nssFicticio,
  sembrarCensoIngreso,
} from "./apoyo/censo";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

// El cirujano de una urgencia debe suplir el día de la entrada (1473): si la base no lo acepta, el
// embudo regresa a «¿Quién lo operó?», lo dice ahí y lo demás sigue como estaba. Datos ficticios.
test.skip(!haySupabase, motivoSinSupabase);
test.use({ viewport: { width: 390, height: 844 } });
test.describe.configure({ timeout: 90_000 });

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const CAPTURAS = process.env.CAPTURAS_CIRUJANO;
const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const opcion = (page: Page, nombre: string | RegExp) =>
  actual(page).getByRole("button", { name: nombre }).first();
const pregunta = (page: Page, texto: string) =>
  expect(actual(page).locator("[data-pregunta]")).toHaveText(texto);

/** El Dr. Tres es de fuera y suple al Dr. Dos; `hasta`: su último día, contado desde hoy. */
const suplir = (s: Awaited<ReturnType<typeof sembrarCensoIngreso>>, hasta: number) =>
  psql(`update public.medicos_base set de_fuera = true, orden_rol = null
         where personal_id = '${s.medicos[2].id}';
        insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta, suplente_id)
        select '${s.unidadId}', '${s.servicioId}', '${s.medicos[1].id}', 'vacaciones', h - 5, h + (${hasta}), '${s.medicos[2].id}'
          from app.hoy_del_servicio('${s.servicioId}') h;`);

async function hastaQuienLoOpero(page: Page) {
  await page.goto("/censo/ingresar");
  const via = page.getByRole("button", { name: /^Posquirúrgico/ });
  await esperarHidratacion(via);
  await via.click();
  await pregunta(page, "¿De qué cirugía viene?");
  await opcion(page, /^Cirugía de urgencia sin programar/).click();
  await pregunta(page, "¿Quién lo operó?");
}

async function identificar(page: Page, nss: string) {
  await embudo(page).getByLabel("NSS").fill(nss);
  await expect(embudo(page).getByText("NSS completo.")).toBeVisible();
  await opcion(page, "Continuar").click();
  await embudo(page).getByLabel("Agregado").fill("2f1980or");
  await opcion(page, "Continuar").click();
  await page.getByLabel("Nombre completo").fill("Paciente Prueba Urgencia");
  await opcion(page, "Continuar").click();
}

test("terminó ayer: sale en «¿Quién lo operó?» con su nota, y no como tratante", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const deFuera = s.medicos[2];
  suplir(s, -1);
  await entrarComoResidente(page, s);
  await hastaQuienLoOpero(page);
  await expect(opcion(page, deFuera.nombre)).toContainText("Ya no está en el servicio");
  await expect(opcion(page, s.medicos[0].nombre)).not.toContainText("Ya no está");
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/termino-ayer.png` });
  await opcion(page, deFuera.nombre).click();
  await identificar(page, nssFicticio());
  await pregunta(page, "¿Quién es su médico tratante?");
  await expect(opcion(page, s.medicos[0].nombre)).toBeVisible();
  await expect(opcion(page, deFuera.nombre)).toHaveCount(0);

  // Dos días después ya no se ofrece.
  psql(`update public.ausentismos set hasta = hasta - 1 where servicio_id = '${s.servicioId}'`);
  // Al salir, el embudo guarda su borrador y al volver lo retoma: se borra ya fuera de él.
  await page.goto("/hoy");
  await page.evaluate(() => sessionStorage.clear());
  await hastaQuienLoOpero(page);
  await expect(opcion(page, s.medicos[0].nombre)).toBeVisible();
  await expect(opcion(page, deFuera.nombre)).toHaveCount(0);
});

test("el cirujano ya no suplía ese día: regresa a «¿Quién lo operó?» con lo demás intacto", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  const [deBase, , deFuera] = s.medicos;
  suplir(s, 0);
  await entrarComoResidente(page, s);
  await hastaQuienLoOpero(page);
  await opcion(page, deFuera.nombre).click();

  const nss = nssFicticio();
  await identificar(page, nss);
  await pregunta(page, "¿Cuál es el diagnóstico?");
  await opcion(page, /Fractura del cuello del fémur/).click();
  await pregunta(page, "Complemento diagnóstico");
  const dx = "Fractura subcapital de cadera derecha";
  await embudo(page).getByLabel("Complemento diagnóstico").fill(dx);
  await opcion(page, "Continuar").click();
  await estudioDeImagen(page);
  await estudioDeImagen(page, "en_espera", "resultado");
  await pregunta(page, "¿Qué cirugía se le hizo?");
  await actual(page)
    .getByRole("combobox", { name: /código CIE-9/ })
    .fill("fijador externo");
  await page.getByRole("option").filter({ hasText: "78.1" }).first().click();
  const operacion = `Fijador externo de prueba ${randomInt(1000)}`;
  await actual(page)
    .locator('[data-buscador-cie="cie9"]')
    .getByLabel("Complemento")
    .fill(operacion);
  await opcion(page, "Continuar").click();
  await pregunta(page, "¿Por qué fue de urgencia?");
  await opcion(page, "Fractura expuesta").click();
  await pregunta(page, "¿En qué cama queda?");
  await embudo(page)
    .getByRole("button", { name: /Ir al resumen/ })
    .click();
  await pregunta(page, "Revisa y confirma");

  // Mientras lo capturaba, sus fechas cambiaron: terminó antes de anoche.
  psql(`update public.ausentismos set hasta = app.hoy_del_servicio('${s.servicioId}') - 2
         where servicio_id = '${s.servicioId}' and suplente_id = '${deFuera.id}'`);
  await opcion(page, "Ingresar al censo").click();
  await pregunta(page, "¿Quién lo operó?");
  await expect(actual(page).getByText("Ese médico no suplía ese día: elige a otro")).toBeVisible();
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/no-suplia.png` });
  expect(await estanciaDe(nss, s.unidadId)).toBeNull();

  // Un toque: otro médico, y otra vez en el resumen con todo lo escrito.
  await opcion(page, deBase.nombre).click();
  await pregunta(page, "Revisa y confirma");
  await expect(embudo(page).locator("#s-nombre")).toContainText("Paciente Prueba Urgencia");
  await expect(embudo(page).locator("#s-dx")).toContainText(dx);
  await expect(embudo(page).locator("#s-operacion")).toContainText(operacion);
  await expect(embudo(page).locator("#s-motivo-urgencia")).toContainText("Fractura expuesta");
  await opcion(page, "Ingresar al censo").click();
  await irAlCensoTrasIngresar(page);
  const e = (await estanciaDe(nss, s.unidadId))?.estancias?.find((x) => !x.egreso_en);
  expect(e?.medico_tratante_id).toBe(deBase.id);
  expect(e?.diagnostico_texto).toBe(dx);
});
