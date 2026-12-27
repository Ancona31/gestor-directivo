import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { agregarPendiente } from "./apoyo/agregar-pendiente";
import { textoDePdf } from "./apoyo/impresion";
import { pacienteEn } from "./apoyo/salidas";
import {
  crearEnlacePersona,
  dispositivoDe,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";
import { abrirBloque } from "./apoyo/tarjeta";

/**
 * Pedido 98 (Ángel, 26 dic: «Sí, propuesta 3»; docs/especificacion/origen/labs-por-pendiente-y-listo.md):
 * lo que pide quien valora se guarda como laboratorio y detiene igual que uno capturado en
 * Laboratorios. Antes, una glucosa de 260 pedida al aceptar la VPO se cerraba con texto: el paciente
 * quedaba «Listo para programar», el Censo decía «En rango» y el jefe lo programaba sin aviso.
 *
 * Cada caso grave tiene su control (la misma cifra por Laboratorios), y antes de contarla se
 * comprueba que sin ella el paciente sí llega a «Listo para programar»: lo que detiene es esa cifra.
 * El único paso que depende de la pantalla del resultado es `registrarLoQuePidio`. Datos ficticios.
 * Con CAPTURAS_98=<carpeta> guarda además las capturas, en claro y oscuro.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.describe.configure({ timeout: 300_000 });

const TELEFONO = { width: 390, height: 844 };
const ESCRITORIO = { width: 1280, height: 900 };
const CARPETA = process.env.CAPTURAS_98;
if (CARPETA) mkdirSync(CARPETA, { recursive: true });

const GRAVES = [
  {
    caso: "glucosa de 260",
    pide: "Glucosa central",
    campo: "glucosa",
    valor: "260",
    motivo: /glucosa 260 mg\/dL, mayor de 190/i,
    enElCenso: /Glucosa mayor de 190/,
    enLaboratorios: /(?<!\d)260(?!\d)/,
  },
  {
    caso: "hemoglobina de 8.5",
    pide: "Biometría hemática",
    campo: "hb",
    valor: "8.5",
    motivo: /Hb 8\.5, menor de 10/i,
    enElCenso: /(?<!\d)8\.5(?!\d)/,
    enLaboratorios: /(?<!\d)8\.5(?!\d)/,
  },
] as const;

const uuid = (x: string) => {
  if (!/^[0-9a-f-]{36}$/.test(x)) throw new Error(`id inválido: ${x}`);
  return x;
};
const estado = (e: string) => psql(`select estado from public.estancias where id = '${uuid(e)}'`);

/** Lo que se hace «por fuera», en otro celular: entrar en el navegador cierra la sesión de antes. */
const OTRO = { nombre: "Residente Dos Prueba", grado: "R1", guardia: "A" };

interface Caso {
  j: Jefatura;
  estanciaId: string;
  nombre: string;
  rpc: (nombre: string, args: Record<string, unknown>) => Promise<unknown>;
}

/** Protocolo completo y normal de ayer; solo le falta la VPO, ya pedida. */
async function sembrar(nombre: string): Promise<Caso> {
  const j = await sembrarJefatura({ otrosResidentes: [OTRO] });
  const rpc = async (n: string, args: Record<string, unknown>) => {
    const r = await d.schema("app").rpc(n as never, args as never);
    if (r.error) throw new Error(`${n}: ${r.error.message}`);
    return r.data as unknown;
  };
  const p = await pacienteEn(j as never, {
    nombre,
    quien: OTRO.nombre,
    cie10: "S72.0",
    cama: "201",
    protocolo: true,
    ingresoHaceHoras: 30,
  });
  const e = uuid(p.estanciaId);
  const d = await dispositivoDe(j.servicioId, OTRO.nombre);
  await rpc("fn_capturar_laboratorios", {
    p_estancia: e,
    p_hb: 13,
    p_tp_seg: 12,
    p_plaquetas: 250000,
    p_glucosa: 100,
    p_tomado_en: new Date(Date.now() - 26 * 3_600_000).toISOString(),
    p_contexto: "prequirurgico",
    p_clave_idempotencia: randomUUID(),
  });
  for (const id of psql(
    `select coalesce(string_agg(id::text, ','), '') from public.pendientes where estancia_id = '${e}'
      and estado = 'abierto' and tipo::text in ('ecg', 'rx_torax', 'rx_lesion')`,
  )
    .split(",")
    .filter(Boolean))
    await rpc("fn_resolver_pendiente", { p_pendiente: id, p_nota: "Ya está" });
  await rpc("fn_capturar_valoracion", {
    p_estancia: e,
    p_tipo: "vpa",
    p_resultado: "apto",
    p_clave_idempotencia: randomUUID(),
  });
  await rpc("fn_pendiente_solicitar", { p_pendiente: abierto(e, "vpo") });
  return { j, estanciaId: e, nombre, rpc };
}

/** Recién ingresado, sin ningún laboratorio. */
async function sembrarSinLaboratorios(nombre: string): Promise<Caso> {
  const j = await sembrarJefatura({ otrosResidentes: [OTRO] });
  const p = await pacienteEn(j as never, {
    nombre,
    quien: OTRO.nombre,
    cama: "202",
    ingresoHaceHoras: 5,
  });
  const d = await dispositivoDe(j.servicioId, OTRO.nombre);
  return {
    j,
    nombre,
    estanciaId: uuid(p.estanciaId),
    rpc: async (n, args) => {
      const r = await d.schema("app").rpc(n as never, args as never);
      if (r.error) throw new Error(`${n}: ${r.error.message}`);
      return r.data as unknown;
    },
  };
}

const abierto = (e: string, tipo: string) =>
  psql(`select coalesce((select id::text from public.pendientes where estancia_id = '${uuid(e)}'
         and tipo = '${tipo}' and estado = 'abierto' order by creado_en desc limit 1), '')`);

async function entrar(
  browser: Browser,
  c: Caso,
  viewport: { width: number; height: number },
  persona: string,
): Promise<Page> {
  const telefono = viewport.width < 900;
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: CARPETA ? 2 : 1,
    hasTouch: telefono,
    isMobile: telefono,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`/e/${await crearEnlacePersona(c.j.servicioId, persona)}`);
  await expect(page).toHaveURL(/\/(hoy|inicio)$/, { timeout: 30_000 });
  await page.waitForLoadState("load");
  return page;
}

async function foto(page: Page, nombre: string) {
  if (!CARPETA) return;
  const ancho = page.viewportSize()?.width;
  for (const tema of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: tema });
    await page.waitForTimeout(500);
    await page.screenshot({
      path: `${CARPETA}/${ancho}-${nombre}-${tema === "light" ? "claro" : "oscuro"}.png`,
    });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** La tabla del Censo se recorre de lado: la última columna queda a la vista para la captura. */
const verSusLaboratorios = (fila: Locator) =>
  fila.getByRole("cell").last().scrollIntoViewIfNeeded();

async function ficha(page: Page, c: Caso): Promise<Locator> {
  await page.goto(`/censo?paciente=${c.estanciaId}`);
  await page.waitForLoadState("load");
  const f = page.getByRole("dialog", { name: c.nombre, exact: true });
  await expect(f).toBeVisible({ timeout: 30_000 });
  return f;
}

/** Abre el pendiente en su segundo tiempo (recabar), con la solicitud ya entregada. */
async function abrirPendiente(page: Page, c: Caso, pendiente: string) {
  if (
    psql(`select count(*) from public.pendiente_solicitudes where pendiente_id = '${uuid(pendiente)}'
           and deshecha_en is null`) === "0"
  )
    await c.rpc("fn_pendiente_solicitar", { p_pendiente: pendiente });
  await ficha(page, c);
  const fila = page.locator(`[id="pendiente-${pendiente}"]`).filter({ visible: true }).first();
  await expect(fila).toBeVisible({ timeout: 30_000 });
  return fila;
}

/** «No apto › Pidió algo y vuelve a valorar › Laboratorios», como lo hace quien recibe la VPO. */
async function pedirEnLaValoracion(page: Page, c: Caso, que: string): Promise<string> {
  const paso = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
  const boton = (n: string | RegExp) => paso.getByRole("button", { name: n }).first();
  const seguir = page.locator("#f-ok").filter({ visible: true }).first();
  await (await abrirPendiente(page, c, abierto(c.estanciaId, "vpo"))).click();
  await page.getByRole("dialog").getByRole("button", { name: "No apto", exact: true }).click();
  await expect(page).toHaveURL(/\/valoracion\?pendiente=/, { timeout: 30_000 });
  await boton(/^Cardiopatía por estudiar/).click();
  await expect(paso.locator("[data-pregunta]")).toHaveText("¿Algún dato que lo complete?");
  await seguir.click();
  await boton(/^Pidió algo y vuelve a valorar/).click();
  await boton(/^Laboratorios/).click();
  await seguir.click();
  await expect(paso.locator("[data-pregunta]")).toHaveText("¿Qué laboratorios?");
  if (await boton(new RegExp(`^${que}$`)).count()) await boton(new RegExp(`^${que}$`)).click();
  else {
    await boton(/^Otros laboratorios/).click();
    await page.getByRole("dialog").getByRole("textbox", { name: "Laboratorios" }).fill(que);
    await seguir.click();
  }
  await page.locator("#f-confirm").click();
  await expect(page.locator("[data-barra-sigue]")).toBeVisible({ timeout: 30_000 });
  return uuid(abierto(c.estanciaId, "lab_especial"));
}

const hojaDeLabs = (page: Page) => page.getByRole("dialog", { name: "Capturar laboratorios" });

/** Un renglón de la hoja: el del estudio, o el que se agrega con su nombre. */
async function escribir(modal: Locator, r: Resultado) {
  if (r.campo) return modal.locator(`input[data-bateria-campo="${r.campo}"]`).fill(r.valor);
  const suyo = modal.getByRole("group", { name: `Resultado de ${r.nombre}` });
  await suyo.getByLabel("Valor").fill(r.valor);
}
interface Resultado {
  valor: string;
  campo?: string;
  nombre?: string;
  unidad?: string;
}

/**
 * Registrar lo que pidió quien valoró, como lo haría una persona. ÚNICO paso que depende de la
 * pantalla: si cambia, se cambia aquí. Cuenta los toques: abrir, el día y «Guardar».
 */
async function registrarLoQuePidio(page: Page, c: Caso, pendiente: string, r: Resultado) {
  await (await abrirPendiente(page, c, pendiente)).click();
  const modal = hojaDeLabs(page);
  await expect(modal).toBeVisible();
  // El día se elige siempre: ninguno viene puesto.
  await expect(modal.getByRole("radio", { checked: true })).toHaveCount(0);
  await foto(page, `capturar-${r.campo ?? "probnp"}`);
  await escribir(modal, r);
  await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
  await modal.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(modal).toBeHidden({ timeout: 30_000 });
  await expect
    .poll(() => psql(`select estado from public.pendientes where id = '${pendiente}'`))
    .toBe("resuelto");
}

/** El control: la misma cifra desde «Capturar laboratorios» de la ficha. */
async function capturarEnLaboratorios(page: Page, c: Caso, r: Resultado) {
  const f = await ficha(page, c);
  await abrirBloque(f, "laboratorios");
  await f.getByRole("button", { name: "Capturar laboratorios" }).first().click();
  const modal = hojaDeLabs(page);
  await expect(modal).toBeVisible();
  await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
  if (r.campo) await escribir(modal, r);
  else {
    await modal.getByRole("button", { name: "Agregar otro" }).click();
    const otro = modal.getByRole("group", { name: "Otro laboratorio 1" });
    await otro.getByLabel("Nombre del laboratorio").fill(r.nombre!);
    await otro.getByLabel("Valor").fill(r.valor);
    await otro.getByLabel("Unidad").fill(r.unidad!);
  }
  await modal.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(modal).toBeHidden({ timeout: 30_000 });
}

/** La VPO vuelve, y ahora es apta: solo la cifra puede detenerlo. */
async function vpoApta(c: Caso) {
  const madre = abierto(c.estanciaId, "vpo");
  if (madre) await c.rpc("fn_pendiente_solicitar", { p_pendiente: madre });
  await c.rpc("fn_capturar_valoracion", {
    p_estancia: c.estanciaId,
    p_tipo: "vpo",
    p_resultado: "apto",
    p_clave_idempotencia: randomUUID(),
  });
}

/** Sin la cifra, el paciente llega a «Listo para programar»: si no, la prueba no probaría nada. */
async function sinEsaCifraSiLlega(nombre: string) {
  const c = await sembrar(nombre);
  await vpoApta(c);
  expect(estado(c.estanciaId)).toBe("listo_para_programar");
}

async function debeDetener(
  browser: Browser,
  page: Page,
  c: Caso,
  g: (typeof GRAVES)[number],
  marca: string,
) {
  // La base: no está listo y nació su «Corregir…».
  expect
    .soft(estado(c.estanciaId), "no llega a «Listo para programar»")
    .not.toBe("listo_para_programar");
  expect
    .soft(
      psql(`select count(*) from public.pendientes where estancia_id = '${c.estanciaId}'
             and estado = 'abierto' and descripcion like 'Corregir%'`),
      "nace su pendiente de corregir",
    )
    .toBe("1");
  // La ficha lo dice y Laboratorios lo enseña.
  const f = await ficha(page, c);
  await expect.soft(f.getByText(g.motivo).first(), "la ficha dice por qué").toBeVisible();
  const labs = await abrirBloque(f, "laboratorios");
  await expect.soft(labs, "se ve en Laboratorios").toContainText(g.enLaboratorios);
  await labs.scrollIntoViewIfNeeded();
  await foto(page, `ficha-${g.campo}${marca}`);
  // El jefe: el Censo lo marca y no se le ofrece programarlo sin aviso.
  const pj = await entrar(browser, c, ESCRITORIO, c.j.medicos[0]);
  await pj.goto("/censo");
  const fila = pj.getByRole("row").filter({ hasText: c.nombre }).first();
  await expect(fila).toBeVisible({ timeout: 30_000 });
  await expect.soft(fila, "el Censo lo marca").toContainText(g.enElCenso);
  // La Hb tiene su propia columna; «En rango» habla de los demás.
  if (g.campo !== "hb")
    await expect.soft(fila, "y no dice que está en rango").not.toContainText(/En rango/);
  await verSusLaboratorios(fila);
  await foto(pj, `censo-${g.campo}${marca}`);
  await pj.goto(`/censo/${c.estanciaId}/programar`);
  await pj.waitForLoadState("load");
  await expect
    .soft(pj.getByText(g.motivo).first(), "al jefe se le dice antes de programar")
    .toBeVisible();
  await expect.soft(pj.getByRole("link", { name: "Programar", exact: true })).toHaveCount(0);
  await pj.context().close();
}

for (const tam of [TELEFONO, ESCRITORIO]) {
  test.describe(`a ${tam.width}`, () => {
    for (const g of GRAVES) {
      test(`${g.caso} pedida al aceptar la VPO detiene como en Laboratorios`, async ({
        browser,
      }) => {
        await sinEsaCifraSiLlega(`Paciente Prueba Sin ${g.campo}`);
        const c = await sembrar(`Paciente Prueba Pedida ${g.campo}`);
        const page = await entrar(browser, c, tam, c.j.residente);
        const pendiente = await pedirEnLaValoracion(page, c, g.pide);
        await registrarLoQuePidio(page, c, pendiente, g);
        await vpoApta(c);
        await debeDetener(browser, page, c, g, "");
        await page.context().close();
      });

      test(`control: ${g.caso} capturada en Laboratorios detiene`, async ({ browser }) => {
        const c = await sembrar(`Paciente Prueba Control ${g.campo}`);
        const page = await entrar(browser, c, tam, c.j.residente);
        await capturarEnLaboratorios(page, c, g);
        await vpoApta(c);
        await debeDetener(browser, page, c, g, "-control");
        await page.context().close();
      });
    }

    test("el proBNP que pidió quien valora se ve en Laboratorios", async ({ browser }) => {
      const c = await sembrar("Paciente Prueba Pedida proBNP");
      const page = await entrar(browser, c, tam, c.j.residente);
      const pendiente = await pedirEnLaValoracion(page, c, "proBNP");
      await registrarLoQuePidio(page, c, pendiente, { nombre: "proBNP", valor: "1450" });
      const labs = await abrirBloque(await ficha(page, c), "laboratorios");
      await expect(labs).toContainText(/proBNP/);
      await expect(labs).toContainText(/1,?450/);
      await labs.scrollIntoViewIfNeeded();
      await foto(page, "ficha-probnp");
      await page.context().close();
    });

    test("control: el proBNP capturado en Laboratorios se ve ahí", async ({ browser }) => {
      const c = await sembrar("Paciente Prueba Control proBNP");
      const page = await entrar(browser, c, tam, c.j.residente);
      await capturarEnLaboratorios(page, c, { nombre: "proBNP", valor: "1450", unidad: "pg/mL" });
      const labs = await abrirBloque(await ficha(page, c), "laboratorios");
      await expect(labs).toContainText(/proBNP/);
      await expect(labs).toContainText(/1,?450/);
      await page.context().close();
    });

    // Lo que pidió quien valora, escrito a mano en un solo renglón: cada estudio a su lugar.
    test("glucosa, hemoglobina y proBNP pedidos en la VPO se ven en cada pantalla", async ({
      browser,
    }) => {
      const c = await sembrar("Paciente Prueba Cada Pantalla");
      const page = await entrar(browser, c, tam, c.j.residente);
      const pendiente = await pedirEnLaValoracion(page, c, "glucosa, hemoglobina y proBNP");
      await (await abrirPendiente(page, c, pendiente)).click();
      const modal = hojaDeLabs(page);
      await expect(modal).toBeVisible();
      await escribir(modal, { campo: "glucosa", valor: "260" });
      await escribir(modal, { campo: "hb", valor: "8.5" });
      // La unidad del proBNP ya está puesta.
      await expect(
        modal.getByRole("group", { name: "Resultado de proBNP" }).getByLabel("Unidad"),
      ).toHaveValue("pg/mL");
      await escribir(modal, { nombre: "proBNP", valor: "1450" });
      await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
      await foto(page, "capturar-los-tres");
      await modal.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(modal).toBeHidden({ timeout: 30_000 });
      await expect
        .poll(() => psql(`select cierre_nota from public.pendientes where id = '${pendiente}'`))
        .toBe("Hb 8.5 g/dL · glucosa 260 mg/dL · proBNP 1450 pg/mL");
      const losTres = async (donde: Locator, que: string) => {
        for (const t of [/(?<!\d)260(?!\d)/, /(?<!\d)8\.5(?!\d)/, /1,?450/])
          await expect.soft(donde, que).toContainText(t, { timeout: 20_000 });
      };

      // Laboratorios de la ficha y su histórico (con su PDF).
      const f = await ficha(page, c);
      await losTres(await abrirBloque(f, "laboratorios"), "Laboratorios de la ficha");
      await expect(f.getByText(GRAVES[0].motivo).first()).toBeVisible();
      await expect(f.getByText(GRAVES[1].motivo).first()).toBeVisible();
      await f.getByRole("button", { name: /^Histórico de laboratorios/ }).click();
      const historico = page.getByRole("dialog", { name: "Histórico de laboratorios" });
      await expect(historico).toBeVisible();
      await historico
        .locator("label")
        .filter({ hasText: /^Tabla$/ })
        .click();
      await losTres(historico, "Histórico");
      await foto(page, "historico");
      const pdfLabs = await page.request.get(
        `/api/laboratorios/historico/impreso?estancia=${c.estanciaId}`,
      );
      expect(pdfLabs.status()).toBe(200);
      expect.soft(await textoDePdf(await pdfLabs.body()), "PDF del histórico").toMatch(/proBNP/);

      // El pase: la franja y «Resultados».
      await page.goto(`/hoy/pase?paciente=${c.estanciaId}&filtro=todos`);
      const tarjeta = page.getByRole("article", { name: new RegExp(c.nombre) }).first();
      await expect(tarjeta).toBeVisible({ timeout: 30_000 });
      await losTres(tarjeta, "la tarjeta del pase");
      await expect.soft(tarjeta).toContainText(GRAVES[0].motivo);
      await foto(page, "pase");
      // En el teléfono es una pestaña; en la computadora ya está a la vista.
      if (tam.width < 900) await tarjeta.getByRole("tab", { name: "Resultados" }).click();
      await losTres(tarjeta, "Resultados del pase");
      await foto(page, "pase-resultados");

      // El protocolo: lo que ya hay, también lo que no es de los básicos.
      await page.goto(`/censo/${c.estanciaId}/protocolo`);
      await page.waitForLoadState("load");
      // La VPO sigue pendiente; lo capturado está en su resumen.
      await page.locator("#o-vpo-pedir").click();
      await losTres(page.locator("body"), "el protocolo");
      await foto(page, "protocolo");

      // La revaloración lleva los números, no solo «se cumplió».
      const madre = abierto(c.estanciaId, "vpo");
      await ficha(page, c);
      await page.locator(`[id="pendiente-${madre}"]`).filter({ visible: true }).first().click();
      await expect(page.locator("[data-captura-formato]").filter({ visible: true })).toContainText(
        "Se cumplió con lo solicitado: Hb 8.5 g/dL · glucosa 260 mg/dL · proBNP 1450 pg/mL.",
      );
      await foto(page, "revaloracion");
      await page.context().close();

      // El Censo del jefe y su hoja impresa.
      const pj = await entrar(browser, c, ESCRITORIO, c.j.medicos[0]);
      await pj.goto("/censo");
      const fila = pj.getByRole("row").filter({ hasText: c.nombre }).first();
      await expect(fila).toContainText(/Glucosa mayor de 190/, { timeout: 30_000 });
      await expect.soft(fila, "el Censo").toContainText("proBNP 1450 pg/mL");
      await expect.soft(fila, "el Censo").toContainText(/(?<!\d)8\.5(?!\d)/);
      const hoja = await textoDePdf(await (await pj.request.get("/api/censo/impreso")).body());
      for (const t of [/(?<!\d)260(?!\d)/, /(?<!\d)8\.5(?!\d)/, /proBNP 1450 pg\/mL/])
        expect.soft(hoja, "la hoja del censo").toMatch(t);
      await pj.context().close();
    });

    // Lo que halló Quirófano: con otras palabras se cerraba en un renglón sin rango y no detenía.
    test("pedido con otras palabras: a su renglón o se pregunta, y detiene", async ({
      browser,
    }) => {
      const c = await sembrar("Paciente Prueba Otras Palabras");
      const page = await entrar(browser, c, tam, c.j.residente);
      const pendiente = await pedirEnLaValoracion(page, c, "Azúcar en sangre");
      await (await abrirPendiente(page, c, pendiente)).click();
      let modal = hojaDeLabs(page);
      await expect(modal.getByText("¿Qué resultado es «Azúcar en sangre»?")).toBeVisible();
      await modal.getByRole("radio", { name: "Glucosa" }).click();
      await escribir(modal, { campo: "glucosa", valor: "260" });
      await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
      await modal.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(modal).toBeHidden({ timeout: 30_000 });
      await vpoApta(c);
      expect(estado(c.estanciaId)).not.toBe("listo_para_programar");
      const corregir = (que: string) =>
        psql(`select count(*) from public.pendientes where estancia_id = '${c.estanciaId}'
               and estado = 'abierto' and descripcion like 'Corregir ${que}%'`);
      expect(corregir("glucosa")).toBe("1");

      const agregar = async (texto: string) =>
        uuid(
          psql(
            `select id from jsonb_populate_record(null::public.pendientes, '${JSON.stringify(
              await c.rpc("fn_crear_pendiente", {
                p_estancia: c.estanciaId,
                p_tipo: "lab_especial",
                p_descripcion: texto,
                p_datos: { escrito: true },
              }),
            )}'::jsonb)`,
          ),
        );
      // La diagonal separa: pide los dos, no solo la hemoglobina.
      await (await abrirPendiente(page, c, await agregar("BH/QS de 6 elementos"))).click();
      modal = hojaDeLabs(page);
      for (const k of ["hb", "glucosa", "creatinina"])
        await expect(modal.locator(`input[data-bateria-campo="${k}"]`)).toBeVisible();
      await foto(page, "capturar-bh-qs");
      await modal.getByRole("button", { name: "Cerrar", exact: true }).last().click();

      // «Hb 8.5» escrito como resultado de otro estudio pasa a su renglón, y ahí detiene.
      const otro = await agregar("Ceruloplasmina");
      await (await abrirPendiente(page, c, otro)).click();
      modal = hojaDeLabs(page);
      await escribir(modal, {
        nombre: "Ceruloplasmina",
        valor: "Hb 8.5 a las 10:30, orina normal",
      });
      await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
      await modal.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(modal.getByText(/Hemoglobina: ya está en su renglón/)).toBeVisible();
      await expect(modal.locator('input[data-bateria-campo="hb"]')).toHaveValue("8.5");
      // Lo demás se queda con su nombre: no se pierde.
      await expect(
        modal.getByRole("group", { name: "Resultado de Ceruloplasmina" }).getByLabel("Valor"),
      ).toHaveValue("orina normal");
      await foto(page, "capturar-a-su-renglon");
      await modal.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(modal).toBeHidden({ timeout: 30_000 });
      await expect.poll(() => corregir("Hb 8.5")).toBe("1");
      await page.context().close();
    });

    test("la glucosa capilar alta avisa y no detiene (Ángel, 26 dic: «Solo avisa»)", async ({
      browser,
    }) => {
      const c = await sembrar("Paciente Prueba Capilar");
      const page = await entrar(browser, c, tam, c.j.residente);
      const pendiente = await pedirEnLaValoracion(page, c, "Glucosa capilar");
      await registrarLoQuePidio(page, c, pendiente, { nombre: "Glucosa capilar", valor: "260" });
      await vpoApta(c);
      expect(estado(c.estanciaId)).toBe("listo_para_programar");
      expect(
        psql(`select count(*) from public.notificaciones where recurso_id = '${c.estanciaId}'
               and titulo like 'Glucosa capilar 260 mg/dL%'
               and cuerpo like '%mayor de 190. Confírmala con una glucosa de laboratorio.%'`),
      ).not.toBe("0");
      await page.context().close();
    });

    test("escrito a mano: lo dudoso se pregunta, y lo raro no dice «En rango»", async ({
      browser,
    }) => {
      const c = await sembrarSinLaboratorios("Paciente Prueba A Mano");
      const page = await entrar(browser, c, tam, c.j.residente);
      const agregar = async (texto: string) => {
        const f = await ficha(page, c);
        await f.getByRole("button", { name: "Agregar pendiente", exact: true }).click();
        const modal = page.getByRole("dialog", { name: "Agregar pendiente" });
        await agregarPendiente(modal, { texto, tipo: "laboratorio" });
        await expect(modal).toBeHidden({ timeout: 20_000 });
        await expect.poll(() => abierto(c.estanciaId, "lab_especial")).not.toBe("");
        return uuid(abierto(c.estanciaId, "lab_especial"));
      };

      // Fuera del catálogo: el número sin unidad se pregunta.
      const raro = await agregar("Ceruloplasmina");
      await (await abrirPendiente(page, c, raro)).click();
      let modal = hojaDeLabs(page);
      await escribir(modal, { nombre: "Ceruloplasmina", valor: "14" });
      await modal.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(modal.getByText("Elige la fecha de la toma")).toBeVisible();
      await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
      await modal.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(modal.getByText(/¿En qué unidad viene Ceruloplasmina\?/)).toBeVisible();
      await foto(page, "capturar-sin-unidad");
      await modal.getByRole("button", { name: "Sin unidad" }).click();
      await modal.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(modal).toBeHidden({ timeout: 30_000 });
      const pj = await entrar(browser, c, ESCRITORIO, c.j.medicos[0]);
      await pj.goto("/censo");
      const fila = pj.getByRole("row").filter({ hasText: c.nombre }).first();
      await expect(fila).toContainText("Ceruloplasmina 14", { timeout: 30_000 });
      await expect.soft(fila).not.toContainText(/Sin laboratorios|En rango/);
      await verSusLaboratorios(fila);
      await foto(pj, "censo-solo-no-basicos");
      const hoja = await textoDePdf(await (await pj.request.get("/api/censo/impreso")).body());
      expect.soft(hoja).toContain("Ceruloplasmina 14");
      expect.soft(hoja).not.toContain("Sin laboratorios");
      await pj.context().close();

      // «Hb pre»: ¿es la hemoglobina o es otro estudio? Lo dice la persona.
      const duda = await agregar("Hb pre");
      await (await abrirPendiente(page, c, duda)).click();
      modal = hojaDeLabs(page);
      await expect(modal.getByText("¿Qué resultado es «Hb pre»?")).toBeVisible();
      await foto(page, "capturar-con-duda");
      await modal.getByRole("radio", { name: "Hemoglobina" }).click();
      await escribir(modal, { campo: "hb", valor: "9.1" });
      await modal.getByRole("radio", { name: "Hoy", exact: true }).click();
      await modal.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(modal).toBeHidden({ timeout: 30_000 });
      await expect
        .poll(() => psql(`select estado from public.pendientes where id = '${duda}'`))
        .toBe("resuelto");
      expect(
        psql(`select hb::float from public.laboratorios where estancia_id = '${c.estanciaId}'
               and anulado_en is null order by creado_en desc limit 1`),
      ).toBe("9.1");

      // Con pura foto: se dice que no cuenta.
      const conFoto = await agregar("Vitamina D");
      await (await abrirPendiente(page, c, conFoto)).click();
      await hojaDeLabs(page).getByRole("button", { name: "Solo tengo la foto" }).click();
      await expect(
        page.getByText("Con pura foto no entra a Laboratorios ni cuenta para los avisos."),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Guardar la foto" })).toBeDisabled();
      await foto(page, "solo-foto");
      await page.context().close();
    });
  });
}
