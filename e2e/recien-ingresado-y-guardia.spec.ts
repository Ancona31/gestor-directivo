import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";
import { abrirSeccion, tituloDeSeccion } from "./apoyo/secciones";
import {
  haySupabase,
  horaLocalDelServicio,
  ipDePrueba,
  motivoSinSupabase,
  psql,
  sembrarJefatura,
  type Jefatura,
} from "./apoyo/supabase";

/**
 * Recién ingresado, ingresos nuevos y la guardia que se reinicia con la entrega (Ángel, 4 dic;
 * 0580–0582; docs/especificacion/origen/recien-ingresado-y-guardia.md).
 *
 * Sin depender de la hora real: cada prueba siembra su propia unidad y le pone una zona fija
 * (`Etc/GMT±N`) en la que ahora son las 12:xx. A esa hora la guardia de hoy ya empezó (07:00) y el
 * relevo todavía es el de hoy (hasta las 19:00): la guardia pasada está sin entregar.
 *  · la marca «Recién ingresado»: el de hace 1 h y el de hace 10 h (guardia de ayer) la llevan; el
 *    de hace 60 h no (dura 48 h a lo más);
 *  · «Ingresos nuevos» en Resumen de piso: solo el de la guardia de ayer, y su lista con un toque;
 *  · la nota roja para todos; el jefe pide la entrega (prioritario a los residentes) y la da por
 *    entregada (queda que la cerró él).
 * Capturas: CAPTURAS=1 las guarda en docs/capturas/u5-recien-ingresado-y-guardia/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const RAIZ = resolve(__dirname, "../docs/capturas/u5-recien-ingresado-y-guardia");

async function foto(page: Page, nombre: string) {
  if (!process.env.CAPTURAS) return;
  mkdirSync(RAIZ, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${RAIZ}/${nombre}.png` });
}

const ID = /^[0-9a-f-]{36}$/;

/** La unidad pasa a una zona fija en la que ahora son las 12:xx (sin tocar el reloj de nadie). */
const mediodiaEn = (servicioId: string) => horaLocalDelServicio(servicioId, 12);

async function sembrarTres(s: ServicioCenso) {
  const hoy = await pacienteEn(s, {
    nombre: `Paciente Prueba Hoy ${s.sufijo}`,
    cama: "301",
    protocolo: true,
    ingresoHaceHoras: 1,
  });
  // Hace 10 h son las 02:xx de hoy: guardia de ayer (de 07:00 a 07:00).
  const ayer = await pacienteEn(s, {
    nombre: `Paciente Prueba Ayer ${s.sufijo}`,
    cama: "302",
    protocolo: true,
    ingresoHaceHoras: 10,
  });
  const viejo = await pacienteEn(s, {
    nombre: `Paciente Prueba Viejo ${s.sufijo}`,
    cama: "303",
    protocolo: true,
    ingresoHaceHoras: 60,
  });
  return { hoy, ayer, viejo };
}

const nota = (page: Page) => page.locator("[data-guardia-sin-entregar]:visible");
const nuevos = (page: Page) => page.locator("[data-ingresos-nuevos]:visible").first();
/** El renglón del nombre (tabla y teléfono): la marca va junto a él. */
const renglon = (page: Page, nombre: string) =>
  page.getByText(nombre, { exact: true }).filter({ visible: true }).first().locator("xpath=..");

for (const ancho of [390, 1280] as const)
  test(`${ancho} px: marca, ingresos nuevos de la guardia de ayer y la nota roja`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: ancho > 600 ? 900 : 844 });
    const s = await sembrarCensoIngreso();
    mediodiaEn(s.servicioId);
    await sembrarTres(s);
    await entrarComoResidente(page, s);

    await page.goto("/hoy");
    await expect(nuevos(page)).toHaveAttribute("data-ingresos-nuevos", "1");
    await expect(nuevos(page)).toContainText("Ingresos nuevos");
    // Plegado, el título del cuadro ya lo dice en rojo; adentro, la nota completa.
    await expect(tituloDeSeccion(page, "guardia")).toContainText("No se ha entregado la guardia");
    await foto(page, `${ancho}-01-resumen-ingresos-nuevos`);
    await abrirSeccion(page, "guardia");
    await expect(nota(page)).toHaveAttribute("data-guardia-sin-entregar", "sin_entregar");
    await expect(nota(page)).toContainText(
      "No se ha entregado la guardia · entregar guardia para actualizar",
    );
    // La guardia que debe la entrega (el residente es de ella) la entrega desde ahí mismo.
    await expect(page.locator("[data-entregar-desde-nota]:visible")).toBeVisible();
    await nota(page).scrollIntoViewIfNeeded();
    await foto(page, `${ancho}-02-cuadro-guardia-sin-entregar`);

    // Un toque: la lista, solo con el de la guardia de ayer.
    await nuevos(page)
      .getByRole("button", { name: /1\s*ingreso nuevo/ })
      .click();
    const hoja = page.getByRole("dialog");
    await expect(hoja.getByText(`Paciente Prueba Ayer ${s.sufijo}`)).toBeVisible();
    await expect(hoja.getByText(`Paciente Prueba Hoy ${s.sufijo}`)).toHaveCount(0);
    await foto(page, `${ancho}-03-lista-ingresos-nuevos`);
    await page.keyboard.press("Escape");

    // Censo: la marca convive con «Completar protocolo».
    await page.goto("/censo");
    const marca = "[data-marca-recien-ingresado]";
    await expect(renglon(page, `Paciente Prueba Hoy ${s.sufijo}`).locator(marca)).toBeVisible();
    await expect(renglon(page, `Paciente Prueba Ayer ${s.sufijo}`).locator(marca)).toBeVisible();
    await expect(renglon(page, `Paciente Prueba Viejo ${s.sufijo}`).locator(marca)).toHaveCount(0);
    await foto(page, `${ancho}-04-censo-marca`);
  });

async function entrarJefe(ctx: BrowserContext, j: Jefatura): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(j.correo);
  await page.getByLabel("Contraseña").fill(j.contrasena);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/jefatura$/, { timeout: 20_000 });
  return page;
}

test("jefe: pide la entrega a los residentes y la da por entregada", async ({ browser }) => {
  const j = await sembrarJefatura();
  if (!ID.test(j.servicioId)) throw new Error("id inválido");
  const unidadId = psql(`select unidad_id from public.servicios where id = '${j.servicioId}'`);
  mediodiaEn(j.servicioId);
  const s: ServicioCenso = {
    servicioId: j.servicioId,
    unidadId,
    residente: j.residente,
    medicos: [],
    sufijo: j.jefe.split(" ").pop()!,
  };
  await sembrarTres(s);

  const ctxJefe = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctxJefe.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const jefe = await entrarJefe(ctxJefe, j);
  await expect(nuevos(jefe)).toHaveAttribute("data-ingresos-nuevos", "1");
  // «Solo tú lo resuelves»: la guardia sin entregar; un toque la abre.
  await jefe.getByRole("button", { name: /^Guardia sin entregar/ }).click();
  await expect(nota(jefe)).toContainText("No se ha entregado la guardia");
  await foto(jefe, "1280-05-tablero-nota-e-ingresos");

  // «Pedir que la entreguen»: texto propuesto, editable; un toque más lo manda.
  await jefe.locator("[data-pedir-entrega]:visible").click();
  const campo = jefe.getByRole("dialog").getByLabel("Texto");
  await expect(campo).toHaveValue("Entregar la guardia · la pidió el jefe");
  await foto(jefe, "1280-06-pedir-entrega");
  await jefe.locator("[data-confirmar-pedir-entrega]").click();
  await expect(jefe.getByText("Se pidió la entrega a todos los residentes.")).toBeVisible();
  expect(
    psql(`select count(*) from public.entregas_pedidas where servicio_id = '${j.servicioId}'`),
  ).toBe("1");

  // Al residente le llega en la franja de prioritarios.
  const ctxRes = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctxRes.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
  const res = await ctxRes.newPage();
  await entrarComoResidente(res, s);
  await res.goto("/hoy");
  const franja = res.locator("[data-franja-entrega-pedida]:visible");
  await expect(franja).toContainText("Entregar la guardia · la pidió el jefe");
  await foto(res, "390-07-residente-entrega-pedida");

  // «Dar por entregada»: queda que la cerró el jefe; la nota y el pedido se van solos.
  await jefe.locator("[data-dar-por-entregada]:visible").click();
  await expect(jefe.getByText(/La diste por entregada/)).toBeVisible();
  expect(
    psql(
      `select string_agg(cierre, ',') from public.entregas_guardia where servicio_id = '${j.servicioId}'`,
    ),
  ).toBe("jefe");
  await jefe.reload();
  await expect(nota(jefe)).toHaveCount(0);
  await foto(jefe, "1280-08-tablero-entregada-por-el-jefe");
  await res.reload();
  await expect(res.locator("[data-franja-entrega-pedida]:visible")).toHaveCount(0);
  await expect(nota(res)).toHaveCount(0);
  await foto(res, "390-09-residente-guardia-al-dia");
  await ctxJefe.close();
  await ctxRes.close();
});
