import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { entrarComoResidente, sembrarCensoIngreso, type ServicioCenso } from "./apoyo/censo";
import { pacienteEn } from "./apoyo/salidas";
import { abrirSeccion } from "./apoyo/secciones";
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
 * (`Etc/GMT±N`) en la que ahora son las 12:xx (o las 20:xx, 06:xx, 08:xx, 23:xx). La guardia de
 * hoy ya empezó (07:00) y la pasada sigue sin entregar: la debe hasta las 07:00 siguientes, en rojo
 * para todos, y pasada la hora de corte todavía la entrega, como tardía (Ángel, 5 dic; 0592).
 *  · la marca «Recién ingresado»: el de hace 1 h y el de hace 10 h (guardia de ayer) la llevan; el
 *    de hace 60 h no (dura 48 h a lo más);
 *  · «Ingresos nuevos» en Resumen de piso: solo el de la guardia de ayer, y su lista con un toque;
 *  · la nota roja para todos, con la letra de la guardia; el jefe pide la entrega (prioritario a
 *    los residentes) y la da por entregada (queda que la cerró él), a mediodía y de noche;
 *  · a las 20:xx sigue roja y el residente la entrega tarde desde la nota; a las 06:xx sigue roja;
 *    a las 07:xx la debida pasa a la del día siguiente (la de ayer queda «no entregada»).
 * Capturas: CAPTURAS=1 las guarda en docs/capturas/u5-recien-ingresado-y-guardia/.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(150_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const RAIZ = resolve(__dirname, "../docs/capturas/u5-recien-ingresado-y-guardia");

async function fotoDe(page: Page, nombre: string) {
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
/** «Cómo va la guardia» (tablero, 16 dic): siempre a la vista, con la nota roja adentro. */
const guardia = (page: Page) => page.locator('[data-seccion="guardia"]');
const nuevos = (page: Page) => page.locator("[data-ingresos-nuevos]:visible").first();
/** El renglón del nombre (tabla y teléfono): la marca va junto a él. */
const renglon = (page: Page, nombre: string) =>
  page.getByText(nombre, { exact: true }).filter({ visible: true }).first().locator("xpath=..");

const foto = fotoDe;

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
    // El mosaico dice qué guardia los entregó (o «Ingresos nuevos» si no hay rol).
    await expect(nuevos(page)).toContainText(/Entregó la Guardia|Ingresos nuevos/);
    // Tablero (16 dic): «Cómo va la guardia» a la vista, con la nota roja completa.
    await expect(guardia(page)).toContainText("No se ha entregado la guardia");
    await foto(page, `${ancho}-01-resumen-ingresos-nuevos`);
    await abrirSeccion(page, "guardia");
    await expect(nota(page)).toHaveAttribute("data-guardia-sin-entregar", "sin_entregar");
    await expect(nota(page)).toContainText(
      "No se ha entregado la guardia A · entregar guardia para actualizar",
    );
    // La guardia que debe la entrega (el residente es de ella) la entrega desde ahí mismo.
    await expect(page.locator("[data-entregar-desde-nota]:visible")).toBeVisible();
    await nota(page).scrollIntoViewIfNeeded();
    await foto(page, `${ancho}-02-cuadro-guardia-sin-entregar`);

    // Un toque: la lista, solo con el de la guardia de ayer.
    await nuevos(page)
      .getByRole("button", { name: /^Ingresos nuevos de la guardia del .*: 1$/ })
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

for (const hora of [12, 23] as const)
  test(`jefe a las ${hora}:xx: pide la entrega a los residentes y la da por entregada`, async ({
    browser,
  }) => {
    const j = await sembrarJefatura();
    if (!ID.test(j.servicioId)) throw new Error("id inválido");
    const unidadId = psql(`select unidad_id from public.servicios where id = '${j.servicioId}'`);
    horaLocalDelServicio(j.servicioId, hora);
    // Las capturas, solo las de mediodía.
    const foto = hora === 12 ? fotoDe : async () => {};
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
    // Los ingresos sembrados caen en la guardia de ayer solo a mediodía (hace 10 h = 02:xx).
    if (hora === 12) await expect(nuevos(jefe)).toHaveAttribute("data-ingresos-nuevos", "1");
    // «Solo tú lo resuelves»: la guardia sin entregar; un toque la abre.
    await jefe.getByRole("button", { name: /^Guardia sin entregar/ }).click();
    await expect(nota(jefe)).toContainText("No se ha entregado la guardia A");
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
    // (El aviso «La diste por entregada» puede irse enseguida: al entregarse, la nota desaparece.)
    await expect
      .poll(() =>
        psql(
          `select string_agg(cierre, ',') from public.entregas_guardia where servicio_id = '${j.servicioId}'`,
        ),
      )
      .toBe("jefe");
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

/** La hora de corte del servicio (las demás pruebas usan todo el relevo, 19:00). */
function corteALas(servicioId: string, hhmm: string) {
  if (!ID.test(servicioId) || !/^\d{2}:\d{2}$/.test(hhmm)) throw new Error("dato inválido");
  psql(`update public.configuracion_servicio
           set banderas = jsonb_set(coalesce(banderas, '{}'::jsonb), '{censo,entrega_hora_corte}', '"${hhmm}"')
         where servicio_id = '${servicioId}'`);
}

/** El relevo que se debe ahora (el día del relevo, en la zona de la unidad). */
const debida = (servicioId: string) =>
  psql(`select app.relevo_que_se_debe('${servicioId}', now())`);

test("20:xx: la guardia A sigue en rojo y el residente la entrega tarde desde la nota", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const s = await sembrarCensoIngreso();
  if (!ID.test(s.servicioId)) throw new Error("id inválido");
  corteALas(s.servicioId, "09:00");
  horaLocalDelServicio(s.servicioId, 20);
  await entrarComoResidente(page, s);
  await page.goto("/hoy");
  await expect(guardia(page)).toContainText("No se ha entregado la guardia A");
  await abrirSeccion(page, "guardia");
  await expect(nota(page)).toContainText(
    "No se ha entregado la guardia A · entregar guardia para actualizar",
  );
  await expect(nota(page)).toContainText("Ya pasó la hora de corte: se entrega como tardía.");
  await nota(page).scrollIntoViewIfNeeded();
  await fotoDe(page, "390-10-guardia-a-las-20-sigue-roja");

  // Un toque en la nota y otro en «Entregar guardia»: queda como tardía.
  await page.locator("[data-entregar-desde-nota]:visible").click();
  await expect(page).toHaveURL(/\/hoy\/entrega$/);
  const actual = page.getByRole("dialog").locator("[data-paso]:not([data-saliente])");
  await expect(actual.locator("[data-pregunta]")).toBeVisible({ timeout: 20_000 });
  for (let i = 0; i < 20; i++) {
    const p = (await actual.locator("[data-pregunta]").textContent()) ?? "";
    if (/ entrega a Guardia /.test(p)) break;
    await actual.getByRole("button", { name: "Siguiente" }).first().click();
  }
  await expect(
    actual.getByText(/^Entrega tardía: la hora de corte era las \d{2}:\d{2}/),
  ).toBeVisible();
  await fotoDe(page, "390-11-entrega-tardia");
  await actual.getByRole("button", { name: "Entregar guardia" }).click();
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toHaveText(
    "Entrega cerrada",
  );
  expect(
    psql(`select string_agg(tarde::text || '|' || cierre || '|' || (relevo = app.dia_de_guardia_de(servicio_id, now()))::text, ',')
            from public.entregas_guardia where servicio_id = '${s.servicioId}'`),
  ).toBe("true|guardia|true");

  // Entregada (aunque tarde), la nota roja se va para todos y la guardia ya está al día.
  await page.goto("/hoy");
  await expect(guardia(page)).not.toContainText("No se ha entregado");
  await abrirSeccion(page, "guardia");
  await expect(nota(page)).toHaveCount(0);
  // Cuenta como entrega no hecha, marcada como tardía.
  expect(
    psql(`select tardias from app.entregas_no_hechas('${s.servicioId}',
                   app.dia_de_guardia_de('${s.servicioId}', now()),
                   app.dia_de_guardia_de('${s.servicioId}', now())) limit 1`),
  ).toBe("1");
});

test("06:xx sigue en rojo y todavía se entrega; a las 07:xx la debida pasa a la del día siguiente", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const s = await sembrarCensoIngreso();
  if (!ID.test(s.servicioId)) throw new Error("id inválido");
  corteALas(s.servicioId, "09:00");
  horaLocalDelServicio(s.servicioId, 6);
  const antes = debida(s.servicioId);
  // A las 06:xx el día de guardia todavía es el de ayer: se debe su relevo.
  expect(antes).toBe(psql(`select app.dia_de_guardia_de('${s.servicioId}', now())`));
  await entrarComoResidente(page, s);
  await page.goto("/hoy");
  await expect(guardia(page)).toContainText("No se ha entregado la guardia A");
  await abrirSeccion(page, "guardia");
  await expect(nota(page)).toContainText("Ya pasó la hora de corte: se entrega como tardía.");
  await expect(page.locator("[data-entregar-desde-nota]:visible")).toBeVisible();
  await nota(page).scrollIntoViewIfNeeded();
  await fotoDe(page, "1280-12-guardia-a-las-06-sigue-roja");

  // Pasan las 07:00 sin entregar: esa queda «no entregada» y se debe la del día siguiente.
  horaLocalDelServicio(s.servicioId, 8, 6);
  expect(debida(s.servicioId)).toBe(psql(`select ('${antes}'::date + 1)::text`));
  // (El conteo de «Entregas no hechas» empieza con la primera entrega del servicio: 0222, 592.)
  await page.reload();
  // La nota sigue roja, ahora por la guardia que se debe hoy (y sin «tardía»: no ha pasado el corte).
  await expect(guardia(page)).toContainText("No se ha entregado la guardia A");
  await abrirSeccion(page, "guardia");
  await expect(nota(page)).toBeVisible();
  await expect(nota(page)).not.toContainText("tardía");
});
