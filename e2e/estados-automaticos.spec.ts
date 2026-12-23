import { expect, test, type Page } from "@playwright/test";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { completarProtocolo, estancia, pacienteEn, pendientesAbiertos } from "./apoyo/salidas";

/**
 * Estados que cambian solos (Ángel, 3 dic; 0420–0422):
 *  · Con el protocolo incompleto, «Completar protocolo»; completo, «Listo para programar». Desde
 *    0580 (Ángel, 4 dic) «Recién ingresado» ya no es un estado sino una marca que convive con él
 *    (hasta las 07:00 del día de guardia siguiente; ver recien-ingresado-y-guardia.spec.ts).
 *  · Ya no existe «Cambiar estado a mano» (ni en la ficha, ni en «Más», ni en el chip del censo).
 *  · Candado de alta: «Ya puede irse» con el protocolo abierto pide por qué se va sin operarse.
 *  · «Alta voluntaria» directa en «Más».
 *  · Listo para alta → a las 24 h, alta demorada; «Empeoró» lo regresa a en evolución.
 * Capturas (opcional): CAPTURAS_DIR=<carpeta> guarda las de 390 y 1280 px.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const embudo = (page: Page) => page.getByRole("dialog");
const actual = (page: Page) => embudo(page).locator("[data-paso]:not([data-saliente])");
const pregunta = (page: Page) => actual(page).locator("[data-pregunta]");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");

async function foto(page: Page, nombre: string) {
  const dir = process.env.CAPTURAS_DIR;
  if (!dir) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/${nombre}.png`, fullPage: false });
}

/** Listo para alta desde hace estas horas (ajuste de prueba como dueño, sin disparadores). */
function listoDesdeHace(estanciaId: string, horas: number) {
  if (!/^[0-9a-f-]{36}$/.test(estanciaId)) throw new Error("id inválido");
  psql(
    `begin; set local session_replication_role = replica; update public.estancias set estado_desde = now() - interval '${Number(horas)} hours' where id = '${estanciaId}'; commit;`,
  );
}

async function sembrarTres(s: ServicioCenso) {
  const recien = await pacienteEn(s, {
    nombre: `Paciente Prueba Recien ${s.sufijo}`,
    cama: "201",
    protocolo: true,
    ingresoHaceHoras: 1,
  });
  const protocolo = await pacienteEn(s, {
    nombre: `Paciente Prueba Protocolo ${s.sufijo}`,
    cama: "202",
    protocolo: true,
    ingresoHaceHoras: 60,
  });
  const listo = await pacienteEn(s, {
    nombre: `Paciente Prueba Listo ${s.sufijo}`,
    cama: "203",
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  await completarProtocolo(s, listo.estanciaId);
  return { recien, protocolo, listo };
}

for (const ancho of [1280, 390] as const)
  test(`${ancho} px: recién ingresado, completar protocolo y listo para programar; sin cambio a mano`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: ancho > 600 ? 900 : 844 });
    const s = await sembrarCensoIngreso();
    const { recien, protocolo, listo } = await sembrarTres(s);
    expect((await estancia(listo.estanciaId))?.estado).toBe("listo_para_programar");
    // La base no guarda «completar protocolo»: es su estado guardado «recién ingresado».
    expect((await estancia(protocolo.estanciaId))?.estado).toBe("recien_ingresado");
    await entrarComoResidente(page, s);
    await page.goto("/censo");
    const chip = (estado: string) => page.locator(`[data-chip-estado="${estado}"]:visible`);
    // El de hace 1 h lleva la marca a cualquier hora; el de hace 60 h, nunca (dura 48 h a lo más).
    // La marca va junto al nombre (tabla y teléfono): en el mismo renglón del nombre.
    const fila = (nombre: string) =>
      page.getByText(nombre, { exact: true }).filter({ visible: true }).first().locator("xpath=..");
    await expect(
      fila(`Paciente Prueba Recien ${s.sufijo}`).locator("[data-marca-recien-ingresado]"),
    ).toBeVisible();
    await expect(
      fila(`Paciente Prueba Protocolo ${s.sufijo}`).locator("[data-marca-recien-ingresado]"),
    ).toHaveCount(0);
    if (ancho > 600) {
      await expect(chip("recien_ingresado")).toHaveCount(0);
      await expect(chip("en_protocolo")).toHaveCount(2);
      await expect(chip("en_protocolo").first()).toHaveText("Completar protocolo");
      await expect(chip("listo_para_programar")).toHaveCount(1);
    } else {
      // Teléfono: grupos por estado, en el orden del recorrido.
      await expect(
        page
          .getByText(/^Completar protocolo · 2$/i)
          .filter({ visible: true })
          .first(),
      ).toBeVisible();
      await expect(page.getByText(/^Recién ingresados · /i).filter({ visible: true })).toHaveCount(
        0,
      );
    }
    // Ya no se cambia el estado a mano desde el censo.
    await expect(page.locator("[data-cambiar-estado]")).toHaveCount(0);
    await foto(page, `censo-tres-estados-${ancho}`);

    // Filtro por estado (barra del escritorio; en el teléfono la lista ya va por grupos): el recién
    // ingresado cuenta en «Completar protocolo».
    if (ancho > 600) {
      await page.getByRole("button", { name: "Filtrar por estado" }).click();
      await expect(page.getByRole("menuitem", { name: /^Recién ingresados/ })).toHaveCount(0);
      await expect(page.getByRole("menuitem", { name: "Completar protocolo · 2" })).toBeVisible();
      await expect(page.getByRole("menuitem", { name: "Listos para programar · 1" })).toBeVisible();
      await foto(page, `censo-filtro-estado-${ancho}`);
      await page.getByRole("menuitem", { name: "Completar protocolo · 2" }).click();
      await expect(
        page.getByText(`Paciente Prueba Protocolo ${s.sufijo}`).filter({ visible: true }).first(),
      ).toBeVisible();
      await expect(
        page.getByText(`Paciente Prueba Listo ${s.sufijo}`).filter({ visible: true }),
      ).toHaveCount(0);
    }

    // Ficha: el estado a la vista, sin «Cambiar»; en «Más», sin «Cambiar estado a mano» y con
    // «Alta voluntaria».
    await page.goto(`/censo?paciente=${protocolo.estanciaId}`);
    const estadoFicha = page.locator("[data-estado-ficha]:visible").first();
    await expect(estadoFicha).toContainText("Completar protocolo");
    await foto(page, `ficha-completar-protocolo-${ancho}`);
    await page.getByRole("button", { name: "Abrir todo" }).first().click();
    await expect(page.getByText("Cambiar estado a mano")).toHaveCount(0);
    const voluntaria = page.getByRole("link", { name: /^Alta voluntaria/ }).first();
    await expect(voluntaria).toBeVisible();
    await voluntaria.scrollIntoViewIfNeeded();
    await foto(page, `ficha-mas-${ancho}`);
    // La ruta vieja dice que ya cambia solo.
    await page.goto(`/censo/${recien.estanciaId}/estado`);
    await expect(page.getByText("El estado cambia solo")).toBeVisible();
  });

test("médico de base: tampoco hay «Cambiar estado a mano»", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const s = await sembrarCensoIngreso();
  const p = await pacienteEn(s, {
    nombre: `Paciente Prueba Base ${s.sufijo}`,
    cama: "204",
    protocolo: true,
    ingresoHaceHoras: 20,
  });
  await page.goto(`/e/${await crearEnlacePersona(s.servicioId, s.medicos[0].nombre)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/);
  await page.goto(`/censo?paciente=${p.estanciaId}`);
  await page.getByRole("button", { name: "Abrir todo" }).first().click();
  await expect(page.getByText("Cambiar estado a mano")).toHaveCount(0);
  await expect(page.locator("[data-cambiar-estado]")).toHaveCount(0);
});

test("candado: «Ya puede irse» con el protocolo abierto pide el motivo y cierra el protocolo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Candado ${s.sufijo}`,
    cama: "205",
    protocolo: true,
    ingresoHaceHoras: 30,
    estado: "en_evolucion",
    motivo: "Manejo médico",
  });
  expect((await pendientesAbiertos(estanciaId)).length).toBeGreaterThan(0);
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${estanciaId}/actualizar`);
  await opcion(page, /^Ya puede irse/).click();
  await expect(pregunta(page)).toHaveText("¿Por qué se va sin operarse?");
  await foto(page, "candado-sin-operarse-390");
  await opcion(page, /^Manejo conservador/).click();
  await expect(resultado(page)).toHaveText(/Actualizado · Ya puede irse/);
  const e = await estancia(estanciaId);
  expect(e?.estado).toBe("listo_para_alta");
  expect(e?.requiere_protocolo).toBe(false);
  const protocolo = [
    "labs_prequirurgicos",
    "labs_tomados",
    "ecg",
    "rx_lesion",
    "rx_torax",
    "vpo",
    "vpa",
  ];
  expect((await pendientesAbiertos(estanciaId)).filter((p) => protocolo.includes(p.tipo))).toEqual(
    [],
  );
  expect(
    psql(
      `select count(*) from public.pendientes where estancia_id = '${estanciaId}' and cierre_nota = 'Se va sin operarse: Manejo conservador (no se opera)' and cierre_decision = 'no_aplica'`,
    ),
  ).not.toBe("0");
  // Deshacer: reabre el protocolo y regresa a en evolución.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(resultado(page)).toHaveText("Sigue en evolución");
  await expect
    .poll(async () => {
      const x = await estancia(estanciaId);
      return [x?.estado, x?.requiere_protocolo];
    })
    .toEqual(["en_evolucion", true]);
  expect((await pendientesAbiertos(estanciaId)).some((p) => protocolo.includes(p.tipo))).toBe(true);
});

test("«Alta voluntaria» desde «Más»: el egreso con ese tipo y el protocolo cerrado", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const s = await sembrarCensoIngreso();
  const { estanciaId } = await pacienteEn(s, {
    nombre: `Paciente Prueba Voluntaria ${s.sufijo}`,
    cama: "206",
    protocolo: true,
    ingresoHaceHoras: 20,
  });
  await entrarComoResidente(page, s);
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.getByRole("button", { name: "Abrir todo" }).first().click();
  await page
    .getByRole("link", { name: /^Alta voluntaria/ })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/censo/${estanciaId}/egreso\\?tipo=alta_voluntaria`));
  await expect(pregunta(page)).toHaveText("¿Cómo se va?");
  await opcion(page, /^Por sus medios/).click();
  await expect(pregunta(page)).toHaveText("Revisa y confirma");
  await opcion(page, "Egresar · Alta voluntaria").click();
  await expect(resultado(page)).toHaveText("Egresado · Alta voluntaria");
  const e = await estancia(estanciaId);
  expect(e?.egreso_tipo).toBe("alta_voluntaria");
  expect(
    psql(
      `select count(*) from public.pendientes where estancia_id = '${estanciaId}' and cierre_nota = 'Se va sin operarse: Alta voluntaria'`,
    ),
  ).not.toBe("0");
});

test("listo para alta → 24 h → alta demorada; «Empeoró» lo regresa a en evolución", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const s = await sembrarCensoIngreso();
  const nombre = `Paciente Prueba Demorada ${s.sufijo}`;
  const { estanciaId } = await pacienteEn(s, { nombre, cama: "207", estado: "listo_para_alta" });
  await entrarComoResidente(page, s);
  await page.goto("/censo");
  const fila = page.getByRole("row").filter({ hasText: nombre });
  await expect(fila.locator("[data-chip-estado]")).toHaveText("Listo para alta");
  // A las 24 h 01 sin egresar: alta demorada (al leer; la base sigue en listo para alta).
  listoDesdeHace(estanciaId, 24 + 1 / 60);
  await page.reload();
  await expect(fila.locator("[data-chip-estado]")).toHaveText("Alta demorada");
  expect((await estancia(estanciaId))?.estado).toBe("listo_para_alta");
  // La ficha pregunta por qué no se ha ido y ofrece «Actualizar hoy».
  await page.goto(`/censo?paciente=${estanciaId}`);
  await expect(page.getByRole("link", { name: "¿Por qué no se ha ido?" }).first()).toBeVisible();
  await page.getByRole("link", { name: "¿Empeoró? Actualizar hoy" }).first().click();
  await expect(opcion(page, /^Ya puede irse/)).toHaveCount(0);
  await opcion(page, /^Empeoró/).click();
  await expect(resultado(page)).toHaveText(/Actualizado · Empeoró/);
  const e = await estancia(estanciaId);
  expect(e?.estado).toBe("en_evolucion");
  expect(e?.estado_motivo).toBe("Empeoró (actualización diaria)");
});
