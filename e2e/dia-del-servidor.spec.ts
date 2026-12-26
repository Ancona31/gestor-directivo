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
