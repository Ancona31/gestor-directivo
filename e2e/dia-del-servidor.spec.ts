import { expect, test, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { estancia, pacienteEn } from "./apoyo/salidas";
import {
  clienteDePruebas,
  haySupabase,
  horaLocalDelServicio,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";
import { abrirBloque } from "./apoyo/tarjeta";

/**
 * «Hoy», «Ayer» y «Antier» son los del hospital según el servidor, no los del reloj del aparato. La
 * unidad se pone en una zona donde el servidor va recién pasada la medianoche (o por llegar a ella)
 * y el reloj del navegador se atrasa o adelanta con `page.clock`.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(120_000);
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const HORA = 3_600_000;
const DIA = 24 * HORA;

/** Reloj del aparato corrido `ms` respecto al real; sigue andando. */
const correrReloj = (page: Page, ms: number) =>
  page.clock.install({ time: new Date(Date.now() + ms) });

/** AAAA-MM-DD de hoy (menos n días) en la unidad, según la base. */
const diaEn = (s: ServicioCenso, menos = 0) =>
  psql(
    `select (app.fecha_local(now(), app.zona_horaria_unidad('${s.unidadId}')) - ${menos})::text`,
  );
/** «AAAA-MM-DD HH:MM» de un instante en la unidad. */
const paredEn = (s: ServicioCenso, iso: string) =>
  psql(
    `select to_char('${iso}'::timestamptz at time zone app.zona_horaria_unidad('${s.unidadId}'), 'YYYY-MM-DD HH24:MI')`,
  );

async function tomasDe(estanciaId: string): Promise<string[]> {
  const { data, error } = await clienteDePruebas()
    .from("baterias_laboratorio")
    .select("tomado_en, creado_en")
    .eq("estancia_id", estanciaId)
    .order("creado_en");
  if (error) throw new Error(error.message);
  return data.map((b) => b.tomado_en);
}

async function abrirCaptura(page: Page, estanciaId: string, nombre: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  const ficha = page.getByRole("dialog", { name: nombre, exact: true });
  await abrirBloque(ficha, "laboratorios");
  return ficha;
}

/** Captura una Hb con el atajo y espera a que quede en la base. */
async function capturarHb(page: Page, estanciaId: string, atajo: string, valor: string) {
  const antes = (await tomasDe(estanciaId)).length;
  await page.getByRole("button", { name: "Capturar laboratorios" }).click();
  const hoja = page.getByRole("dialog", { name: "Capturar laboratorios" });
  await hoja.getByRole("radio", { name: atajo, exact: true }).click();
  await expect(hoja.getByRole("radio", { name: atajo, exact: true })).toBeChecked();
  await hoja.getByLabel("Hemoglobina").fill(valor);
  await hoja.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect.poll(async () => (await tomasDe(estanciaId)).length).toBe(antes + 1);
  await expect(hoja).toHaveCount(0);
  return (await tomasDe(estanciaId)).at(-1)!;
}

const actual = (page: Page) => page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
const opcion = (page: Page, n: string | RegExp) =>
  actual(page).getByRole("button", { name: n }).first();
const resultado = (page: Page) => page.locator("[data-prueba=resultado-salida]:visible");

async function abrirFicha(page: Page, estanciaId: string, nombre: string) {
  await page.goto(`/censo?paciente=${estanciaId}`);
  await page.waitForLoadState("load");
  const ficha = page.getByRole("dialog", { name: nombre, exact: true });
  await expect(ficha).toBeVisible();
  return ficha;
}

/** En evolución y sin nada pendiente: la ficha ofrece «Dar de alta». */
async function alCorriente(s: ServicioCenso, nombre: string, cama: string) {
  const p = await pacienteEn(s, { nombre, cama, ingresoHaceHoras: 80 });
  psql(`update public.pendientes set estado = 'resuelto', cerrado_en = now(), cierre_decision = 'hecho'
         where estancia_id = '${p.estanciaId}' and estado = 'abierto'`);
  return p;
}
const fechaDelAlta = (estanciaId: string) =>
  psql(
    `select fecha from public.altas_iniciadas where estancia_id = '${estanciaId}' and cancelada_en is null`,
  );
/** «26/12» de «2026-12-26». */
const diaMes = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/** Traslado a otra unidad, con ese día, a las 08:00 y sin folio: queda en «Revisa y confirma». */
async function llegarAlResumenDelTraslado(page: Page, estanciaId: string, dia: RegExp) {
  await page.goto(`/censo/${estanciaId}/tercer-nivel`);
  await actual(page).locator("input").fill("Unidad de prueba");
  await actual(page).getByRole("button", { name: "Continuar" }).click();
  await opcion(page, dia).click();
  await opcion(page, "08:00").click();
  await opcion(page, "Después").click();
  await expect(opcion(page, "Registrar traslado")).toBeVisible();
}

for (const [caso, corre, zonaDelAparato] of [
  ["atrasado 2 h", -2 * HORA, "America/Mexico_City"],
  ["adelantado 1 día y en otra zona", DIA, "Asia/Tokyo"],
] as const)
  test.describe(`aparato ${caso}, servidor recién pasada la medianoche`, () => {
    test.use({ timezoneId: zonaDelAparato });

    test("Hoy, Ayer y Antier de laboratorios guardan el día correcto", async ({ page }) => {
      const s = await sembrarCensoIngreso();
      horaLocalDelServicio(s.servicioId, 0);
      const nombre = `Paciente Prueba Dia ${s.sufijo}`;
      const p = await pacienteEn(s, { nombre, cama: "101", ingresoHaceHoras: 80 });
      await correrReloj(page, corre);
      await entrarComoResidente(page, s);
      const ficha = await abrirCaptura(page, p.estanciaId, nombre);
      for (const [atajo, menos, valor] of [
        ["Antier", 2, "11.1"],
        ["Ayer", 1, "11.2"],
        ["Hoy", 0, "11.3"],
      ] as const) {
        const toma = await capturarHb(page, p.estanciaId, atajo, valor);
        expect(paredEn(s, toma).slice(0, 10), atajo).toBe(diaEn(s, menos));
        // Y así se lee en la ficha.
        await expect(ficha.locator("[data-toma]", { hasText: atajo })).toHaveCount(1);
      }
    });

    test("egreso «Antier» a las 12:00 y salida de la unidad a las 23:50", async ({ page }) => {
      const s = await sembrarCensoIngreso();
      horaLocalDelServicio(s.servicioId, 0);
      const a = await pacienteEn(s, {
        nombre: `Paciente Prueba Egreso ${s.sufijo}`,
        cama: "102",
        estado: "listo_para_alta",
        ingresoHaceHoras: 80,
      });
      const b = await pacienteEn(s, {
        nombre: `Paciente Prueba Fuera ${s.sufijo}`,
        cama: "103",
        ingresoHaceHoras: 80,
      });
      await correrReloj(page, corre);
      await entrarComoResidente(page, s);

      await page.goto(`/censo/${a.estanciaId}/egreso`);
      await actual(page).getByRole("button", { name: "Egresó antes: cambiar la hora" }).click();
      await opcion(page, /^Otra hora · hoy, ayer o antier/).click();
      await opcion(page, /^Antier/).click();
      await actual(page).locator("input").fill("12:00");
      await actual(page).getByRole("button", { name: "Continuar" }).click();
      await opcion(page, /^Por sus medios/).click();
      await expect(resultado(page)).toHaveText("Egresado · Alta");
      const e = await estancia(a.estanciaId);
      expect(paredEn(s, e!.egreso_en!)).toBe(`${diaEn(s, 2)} 12:00`);

      // «Si es de antes de la medianoche, se toma la de ayer.»
      await page.goto(`/censo/${b.estanciaId}/fuera`);
      await actual(page).locator("input").fill("Unidad de prueba");
      await actual(page).getByRole("button", { name: "Continuar" }).click();
      await opcion(page, /^Estudio/).click();
      await opcion(page, /^Otra hora/).click();
      await actual(page).locator("input").fill("23:50");
      await actual(page).getByRole("button", { name: "Continuar" }).click();
      await opcion(page, /^Se guarda/).click();
      await expect(resultado(page)).toHaveText("Fuera de la unidad");
      const salio = psql(
        `select salio_en from public.salidas_de_unidad where estancia_id = '${b.estanciaId}'`,
      );
      expect(paredEn(s, salio)).toBe(`${diaEn(s, 1)} 23:50`);
    });

    test("«Dar de alta» para mañana y traslado para mañana: el día del hospital", async ({
      page,
    }) => {
      const s = await sembrarCensoIngreso();
      horaLocalDelServicio(s.servicioId, 0);
      const nombre = `Paciente Prueba Alta ${s.sufijo}`;
      const a = await alCorriente(s, nombre, "107");
      const b = await pacienteEn(s, {
        nombre: `Paciente Prueba Traslado ${s.sufijo}`,
        cama: "108",
        ingresoHaceHoras: 80,
      });
      await correrReloj(page, corre);
      await entrarComoResidente(page, s);

      const ficha = await abrirFicha(page, a.estanciaId, nombre);
      await ficha.locator("[data-dar-de-alta]").click();
      const manana = page.locator('[data-para-cuando="1"]');
      // La fecha que se lee en la opción es la que guarda la base.
      await expect(manana).toContainText(diaMes(diaEn(s, -1)));
      await manana.click();
      await expect(ficha.locator("[data-de-alta]")).toContainText("Alta para mañana");
      expect(fechaDelAlta(a.estanciaId)).toBe(diaEn(s, -1));

      await llegarAlResumenDelTraslado(page, b.estanciaId, /^Mañana/);
      await expect(page.locator("#s-tf")).toContainText("Mañana");
      await opcion(page, "Registrar traslado").click();
      // La confirmación también lo dice con el día del hospital.
      await expect(page.getByText(/Unidad de prueba · Mañana · .* 08:00/)).toBeVisible();
      const recibe = psql(
        `select envio_tercer_nivel_en from public.estancias where id = '${b.estanciaId}'`,
      );
      expect(paredEn(s, recibe)).toBe(`${diaEn(s, -1)} 08:00`);
    });
  });

test("«Completar protocolo»: «Antier» de los laboratorios, con el aparato atrasado", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  horaLocalDelServicio(s.servicioId, 0);
  const p = await pacienteEn(s, {
    nombre: `Paciente Prueba Protocolo ${s.sufijo}`,
    cama: "106",
    protocolo: true,
    ingresoHaceHoras: 80,
  });
  await correrReloj(page, -2 * HORA);
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${p.estanciaId}/protocolo`);
  await actual(page).getByRole("radio", { name: "Antier", exact: true }).click();
  const hb = actual(page).locator('input[data-bateria-campo="hb"]');
  await expect(hb).toBeFocused();
  for (const v of ["11", "12"]) {
    await page.keyboard.type(v);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.type("190");
  await opcion(page, "Siguiente").click();
  const pregunta = actual(page).locator("[data-pregunta]");
  for (const q of [
    "¿Ya tiene electrocardiograma?",
    "¿Ya tiene radiografía de la lesión?",
    "¿Ya tiene tele de tórax?",
    "Valoración preoperatoria (VPO)",
    "Valoración preanestésica (VPA)",
  ]) {
    await expect(pregunta).toHaveText(q);
    await opcion(page, /^Aún no/).click();
  }
  await expect(page.locator("#s-hb")).toContainText("Antier");
  await opcion(page, "Guardar protocolo").click();
  await expect.poll(async () => (await tomasDe(p.estanciaId)).length).toBe(1);
  expect(paredEn(s, (await tomasDe(p.estanciaId))[0])).toBe(`${diaEn(s, 2)} 08:00`);
});

test("la pantalla abierta desde antes de la medianoche avanza de día", async ({ page }) => {
  const s = await sembrarCensoIngreso();
  horaLocalDelServicio(s.servicioId, 23);
  const nombre = `Paciente Prueba Medianoche ${s.sufijo}`;
  const p = await pacienteEn(s, { nombre, cama: "104", ingresoHaceHoras: 80 });
  await correrReloj(page, -2 * HORA);
  await entrarComoResidente(page, s);
  await abrirCaptura(page, p.estanciaId, nombre);
  await page.getByRole("button", { name: "Capturar laboratorios" }).click();
  const hoja = page.getByRole("dialog", { name: "Capturar laboratorios" });
  const atajo = (n: string) => hoja.getByRole("radio", { name: n, exact: true });
  await atajo("Hoy").click();
  const tomados = hoja.getByText(/^Tomados el/);
  const antes = await tomados.innerText();
  // Pasa la medianoche del hospital con la hoja abierta.
  await page.clock.fastForward("01:01:00");
  // El día elegido no se mueve: ahora es «Ayer». Y «Hoy» ya es el día nuevo.
  await expect(atajo("Ayer")).toBeChecked();
  await expect(tomados).toHaveText(antes);
  await atajo("Hoy").click();
  await expect(tomados).not.toHaveText(antes);
  await atajo("Ayer").click();
  await expect(tomados).toHaveText(antes);
});

test("dos hospitales con zonas distintas: cada uno con su «Ayer»", async ({ browser }) => {
  const dias: string[] = [];
  for (const hora of [0, 22]) {
    const s = await sembrarCensoIngreso();
    horaLocalDelServicio(s.servicioId, hora);
    const nombre = `Paciente Prueba Zona ${s.sufijo}`;
    const p = await pacienteEn(s, { nombre, cama: "105", ingresoHaceHoras: 80 });
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    });
    const page = await ctx.newPage();
    await correrReloj(page, -3 * HORA);
    await entrarComoResidente(page, s);
    await abrirCaptura(page, p.estanciaId, nombre);
    const toma = await capturarHb(page, p.estanciaId, "Ayer", "12.1");
    // Sin hora, la de siempre: las 08:00 de ese día en el hospital.
    expect(paredEn(s, toma)).toBe(`${diaEn(s, 1)} 08:00`);
    dias.push(toma);
    await ctx.close();
  }
  expect(dias[0]).not.toBe(dias[1]);
});

// ── La hora del aparato salta con la pantalla abierta ──────────────────────────

/** Le mueven la hora al aparato; el tiempo corrido (`performance.now`) sigue igual. */
const saltar = (page: Page, ms: number) => page.clock.setSystemTime(new Date(Date.now() + ms));
const hojaDeLabs = (page: Page) => page.getByRole("dialog", { name: "Capturar laboratorios" });
const atajo = (page: Page, n: string) =>
  hojaDeLabs(page).getByRole("radio", { name: n, exact: true });

async function pacienteConLabs(page: Page, hora: number, que: string) {
  const s = await sembrarCensoIngreso();
  horaLocalDelServicio(s.servicioId, hora);
  const nombre = `Paciente Prueba ${que} ${s.sufijo}`;
  const p = await pacienteEn(s, { nombre, cama: "109", ingresoHaceHoras: 80 });
  await correrReloj(page, 0);
  await entrarComoResidente(page, s);
  await abrirCaptura(page, p.estanciaId, nombre);
  return { s, p };
}

for (const [caso, ms] of [
  ["adelante", 2 * DIA],
  ["atrás", -2 * DIA],
] as const)
  test(`salto de la hora hacia ${caso}: se confirma con el servidor, sin un toque más`, async ({
    page,
  }) => {
    const { s, p } = await pacienteConLabs(page, 12, "Salto");
    await saltar(page, ms);
    const pregunta = page.waitForResponse("**/api/version");
    const toma = await capturarHb(page, p.estanciaId, "Ayer", "10.4");
    await pregunta;
    expect(paredEn(s, toma)).toBe(`${diaEn(s, 1)} 08:00`);
  });

test("salto de la hora sin red: no se elige ni se guarda ningún día, y al volver la red sí", async ({
  page,
}) => {
  const { s, p } = await pacienteConLabs(page, 12, "Sin Red");
  await page.getByRole("button", { name: "Capturar laboratorios" }).click();
  await atajo(page, "Hoy").click();
  await hojaDeLabs(page).getByLabel("Hemoglobina").fill("10.7");
  // Solo la pregunta: sin nada de red, el refresco en vivo saca la pantalla a «Sin conexión».
  await page.route("**/api/version", (r) => r.abort());
  await saltar(page, 2 * DIA);
  // Elegir: lo dice y no marca nada.
  await atajo(page, "Ayer").click();
  await expect(hojaDeLabs(page).getByText(/No se pudo confirmar la hora/)).toBeVisible();
  await expect(atajo(page, "Ayer")).not.toBeChecked();
  // Guardar: tampoco, y lo escrito sigue.
  await hojaDeLabs(page).getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(hojaDeLabs(page).getByText(/No se pudo confirmar la hora/)).toHaveCount(2);
  await expect(hojaDeLabs(page).getByLabel("Hemoglobina")).toHaveValue("10.7");
  expect(await tomasDe(p.estanciaId)).toEqual([]);
  // Vuelve la red: la hora se confirma sola, y queda el día que se había elegido antes del salto.
  await page.unroute("**/api/version");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(atajo(page, "Hoy")).toBeChecked();
  await hojaDeLabs(page).getByRole("button", { name: "Guardar", exact: true }).click();
  await expect.poll(async () => (await tomasDe(p.estanciaId)).length).toBe(1);
  expect(paredEn(s, (await tomasDe(p.estanciaId))[0]).slice(0, 10)).toBe(diaEn(s));
});

test("el equipo durmió y pasó la medianoche: al volver, los días ya son los de hoy", async ({
  page,
}) => {
  await pacienteConLabs(page, 23, "Dormido");
  await page.getByRole("button", { name: "Capturar laboratorios" }).click();
  await atajo(page, "Hoy").click();
  const tomados = hojaDeLabs(page).getByText(/^Tomados el/);
  const antes = await tomados.innerText();
  // Dormido 2 h: el reloj avanzó, el tiempo corrido no; el servidor también va 2 h después.
  await page.route("**/api/version", (r) =>
    r.fulfill({
      json: { version: "local" },
      headers: { date: new Date(Date.now() + 2 * HORA).toUTCString() },
    }),
  );
  await saltar(page, 2 * HORA);
  // Antes de que la pantalla se entere: tocar «Hoy» pensando en el día de antes no lo cambia.
  await atajo(page, "Hoy").click();
  await expect(hojaDeLabs(page).getByText(/Cambió el día/)).toBeVisible();
  await expect(atajo(page, "Ayer")).toBeChecked();
  await expect(tomados).toHaveText(antes);
  // Ya al día, un toque.
  await atajo(page, "Hoy").click();
  await expect(tomados).not.toHaveText(antes);
  await expect(hojaDeLabs(page).getByText(/Cambió el día/)).toHaveCount(0);
});

test("al volver a la app se pregunta la hora aunque los relojes coincidan", async ({ page }) => {
  await pacienteConLabs(page, 23, "Vuelve");
  await page.getByRole("button", { name: "Capturar laboratorios" }).click();
  await atajo(page, "Hoy").click();
  await page.route("**/api/version", (r) =>
    r.fulfill({
      json: { version: "local" },
      headers: { date: new Date(Date.now() + 2 * HORA).toUTCString() },
    }),
  );
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  await expect(atajo(page, "Ayer")).toBeChecked();
});

test("la confirmación del traslado dice el día del hospital aunque en Mérida sea otro", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  // UTC+14, o UTC−12 en las horas en que aquella cae en el mismo día que Mérida (UTC−6).
  const h = new Date().getUTCHours();
  const zona = h >= 5 && h < 11 ? "Etc/GMT+12" : "Etc/GMT-14";
  psql(`update public.unidades set zona_horaria = '${zona}' where id = '${s.unidadId}'`);
  const p = await pacienteEn(s, {
    nombre: `Paciente Prueba Lejos ${s.sufijo}`,
    cama: "113",
    ingresoHaceHoras: 80,
  });
  await entrarComoResidente(page, s);
  await llegarAlResumenDelTraslado(page, p.estanciaId, /^Mañana/);
  await opcion(page, "Registrar traslado").click();
  await expect(page.getByText(/Unidad de prueba · Mañana · .* 08:00/)).toBeVisible();
});

// ── Pasa la medianoche con el embudo abierto ───────────────────────────────────

test("medianoche con el traslado en el resumen: dice «Ayer», no la fecha en crudo", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  horaLocalDelServicio(s.servicioId, 23);
  const p = await pacienteEn(s, {
    nombre: `Paciente Prueba Resumen ${s.sufijo}`,
    cama: "110",
    ingresoHaceHoras: 80,
  });
  await correrReloj(page, -2 * HORA);
  await entrarComoResidente(page, s);
  await llegarAlResumenDelTraslado(page, p.estanciaId, /^Hoy/);
  const fecha = page.locator("#s-tf");
  await expect(fecha).toContainText("Hoy");
  await page.clock.fastForward("01:01:00");
  await expect(fecha).toContainText("Ayer");
  await expect(fecha).not.toContainText(/\d{4}-\d{2}/);
});

test("medianoche con la hora del egreso escrita: la hora se queda y es la de ayer", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  horaLocalDelServicio(s.servicioId, 23);
  // Ingresó ese mismo día: no se pregunta el día.
  const p = await pacienteEn(s, {
    nombre: `Paciente Prueba Hora ${s.sufijo}`,
    cama: "111",
    estado: "listo_para_alta",
    ingresoHaceHoras: 5,
  });
  await correrReloj(page, -2 * HORA);
  await entrarComoResidente(page, s);
  await page.goto(`/censo/${p.estanciaId}/egreso`);
  await actual(page).getByRole("button", { name: "Egresó antes: cambiar la hora" }).click();
  await opcion(page, /^Otra hora/).click();
  const hora = actual(page).locator("input");
  await hora.fill("22:00");
  await page.clock.fastForward("01:01:00");
  await expect(actual(page).getByText(/^Ayer, /)).toBeVisible();
  await expect(hora).toHaveValue("22:00");
  await actual(page).getByRole("button", { name: "Continuar" }).click();
  await opcion(page, /^Por sus medios/).click();
  await expect(resultado(page)).toHaveText("Egresado · Alta");
  const e = await estancia(p.estanciaId);
  // En la base todavía no es medianoche: ese día es hoy.
  expect(paredEn(s, e!.egreso_en!)).toBe(`${diaEn(s)} 22:00`);
});

test("medianoche con la ficha abierta: «Alta para mañana» pasa sola a «Alta para hoy»", async ({
  page,
}) => {
  const s = await sembrarCensoIngreso();
  horaLocalDelServicio(s.servicioId, 23);
  const nombre = `Paciente Prueba Manana ${s.sufijo}`;
  const p = await alCorriente(s, nombre, "112");
  await correrReloj(page, -2 * HORA);
  await entrarComoResidente(page, s);
  const ficha = await abrirFicha(page, p.estanciaId, nombre);
  await ficha.locator("[data-dar-de-alta]").click();
  await page.locator('[data-para-cuando="1"]').click();
  const tarjeta = ficha.locator("[data-de-alta]");
  await expect(tarjeta).toContainText("Alta para mañana");
  await page.clock.fastForward("01:01:00");
  await expect(tarjeta).toContainText("Alta para hoy");
});
