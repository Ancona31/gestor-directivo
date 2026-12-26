import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  capturar,
  chip,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import {
  clienteDePruebas,
  haySupabase,
  idDe,
  ipDePrueba,
  motivoSinSupabase,
  nombrarSuplenteHoy,
  psql,
} from "./apoyo/supabase";

/**
 * Cirujano, sangre y notas de la misma cirugía entre dos personas (1460): la jefa y su suplente, cada quien en su
 * navegador, en computadora y a 390 px. Con el interruptor encendido solo en el hospital de la prueba:
 *  1. Datos distintos a la vez: se guardan los dos.  2. Las mismas notas a la vez: a quien llega después se le dice qué
 *  hay y no pierde lo que escribió.  3. El cirujano: «Poner» el suyo.  4. Que le cambien el tiempo de sala mientras escribe
 *  no estorba.
 * Y apagado, como antes: queda lo último y no hay aviso. Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

const TAMANOS = [
  ["computadora", { width: 1440, height: 900 }],
  ["teléfono", { width: 390, height: 844 }],
] as const;

async function cuentaDelSuplente(e: Escenario) {
  const id = uuid(await idDe(e.servicioId, e.j.medicos[0]));
  const correo = `suplente-${randomBytes(4).toString("hex")}@ejemplo.test`;
  const contrasena = `Prueba-${randomBytes(6).toString("hex")}`;
  const { data, error } = await clienteDePruebas().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`cuenta del suplente: ${error?.message}`);
  psql(
    `update public.personal set auth_user_id = '${uuid(data.user.id)}', requiere_segundo_factor = false where id = '${id}'`,
  );
  nombrarSuplenteHoy(id);
  return { ...e.j, correo, contrasena };
}

const proteger = (e: Escenario, activo: boolean) =>
  psql(`select app.proteger_guardados(id, 'quirofano', ${activo}) from public.servicios
         where unidad_id = '${e.unidadId}'`);

const hay = (e: Escenario) =>
  psql(`select concat_ws('|', coalesce(p.nombre_completo, '-'), coalesce(c.sangre_paquetes || c.sangre_tipo, '-'),
               coalesce(replace(c.notas, chr(10), ' / '), '-'))
          from public.cirugias c left join public.personal p on p.id = c.cirujano_id
         where c.id = '${uuid(e.cx.rosa)}'`);
const poner = (e: Escenario, cirujano: string | null, notas: string | null) =>
  psql(`update public.cirugias set sangre_paquetes = null, sangre_tipo = null,
               cirujano_id = ${cirujano ? `(select id from public.personal where servicio_id = '${e.servicioId}' and nombre_completo = '${cirujano}')` : "null"},
               notas = ${notas ? `'${notas}'` : "null"}
         where id = '${uuid(e.cx.rosa)}'`);

/** La ficha de Rosa, con los datos listos para cambiarse. */
async function abrirDatos(page: Page, e: Escenario) {
  await page.goto(
    `/quirofano?vista=${page.viewportSize()!.width < 700 ? "dia" : "semana"}&fecha=${e.dia(1)}`,
  );
  await expect(chip(page, e.prog.rosa)).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(chip(page, e.prog.rosa));
  await chip(page, e.prog.rosa).click();
  const ficha = page.getByRole("dialog", { name: /Rosa May/ });
  const mas = ficha.locator("[data-ms-mas-datos]");
  if (await mas.isVisible()) await mas.click();
  await ficha.locator("[data-ms-cambiar-datos]").click();
  return {
    page,
    datos: ficha.locator("[data-ms-datos]"),
    notas: ficha.getByRole("textbox", { name: "Notas" }),
    cirujano: ficha.getByRole("combobox"),
    guardar: ficha.locator("[data-ms-guardar-datos]"),
    async pedirSangre() {
      await ficha.getByRole("switch", { name: "Requiere sangre" }).click();
      await ficha.getByRole("button", { name: "O−", exact: true }).click();
    },
  };
}
type Datos = Awaited<ReturnType<typeof abrirDatos>>;
const tarjeta = (d: Datos) =>
  d.page
    .getByRole("dialog")
    .filter({ has: d.page.getByRole("button", { name: /^Dejar / }) })
    .last();
const listo = (d: Datos) =>
  expect(d.datos).toHaveAttribute("data-ms-datos", "", { timeout: 20_000 });

for (const [nombre, viewport] of TAMANOS) {
  const dosPersonas = async (browser: Browser, activo: boolean) => {
    const e = await sembrarMiServicio();
    proteger(e, activo);
    const cuentas = [e.j, await cuentaDelSuplente(e)];
    const paginas: Page[] = [];
    for (const j of cuentas) {
      const ctx = await browser.newContext({
        viewport,
        hasTouch: viewport.width < 700,
        extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      });
      ctx.setDefaultTimeout(15_000);
      const page = await ctx.newPage();
      await entrarJefe(page, j);
      paginas.push(page);
    }
    return {
      e,
      abrir: () => Promise.all(paginas.map((p) => abrirDatos(p, e))) as Promise<[Datos, Datos]>,
      cerrar: () => Promise.all(paginas.map((p) => p.context().close())),
    };
  };

  test(`${nombre}: los dos guardan a la vez y no se pierde nada`, async ({ browser }) => {
    const { e, abrir, cerrar } = await dosPersonas(browser, true);
    const [, medico2, medico3] = e.j.medicos;

    // 1. Datos distintos.
    poner(e, null, null);
    let [ana, beto] = await abrir();
    await ana.cirujano.selectOption({ label: medico2 });
    await ana.notas.fill("Torre de artroscopia");
    await beto.pedirSangre();
    await Promise.all([ana.guardar.click(), beto.guardar.click()]);
    await Promise.all([listo(ana), listo(beto)]);
    expect(hay(e)).toBe(`${medico2}|2O-|Torre de artroscopia`);
    // Con la ficha abierta, el «en vivo» espera a que se cierre: al volver a abrirla, los dos ven todo.
    for (const d of await abrir()) {
      await expect(d.cirujano.locator("option:checked")).toHaveText(medico2);
      await expect(d.notas).toHaveValue("Torre de artroscopia");
      await expect(d.datos.getByRole("switch", { name: "Requiere sangre" })).toBeChecked();
    }

    // 2. Las mismas notas, en el mismo momento: gana una; la otra ve cuál y conserva lo suyo.
    poner(e, medico2, null);
    [ana, beto] = await abrir();
    await ana.notas.fill("Nota de Ana");
    await beto.notas.fill("Nota de Beto");
    await Promise.all([ana.guardar.click(), beto.guardar.click()]);
    await expect
      .poll(async () => (await tarjeta(ana).count()) + (await tarjeta(beto).count()), {
        timeout: 20_000,
      })
      .toBe(1);
    const perdio = (await tarjeta(ana).count()) ? ana : beto;
    const [primera, segunda] =
      perdio === ana ? ["Nota de Beto", "Nota de Ana"] : ["Nota de Ana", "Nota de Beto"];
    await listo(perdio === ana ? beto : ana);
    expect(hay(e)).toBe(`${medico2}|-|${primera}`);
    const t = tarjeta(perdio);
    await expect(t.getByRole("heading", { name: "Alguien más ya lo escribió" })).toBeVisible();
    await expect(t.locator("[data-choque-renglon=ahora]")).toContainText(primera);
    await expect(t.locator("[data-choque-renglon=ahora]")).toContainText(/hace/);
    await expect(t.locator("[data-choque-renglon=tuyo]")).toContainText(segunda);
    await capturar(perdio.page, `choque-notas-${nombre}`);
    // Dejar la de ahora no guarda nada, y lo escrito sigue en la ficha.
    await t.getByRole("button", { name: "Dejar solo el de ahora" }).click();
    await expect(t).toBeHidden();
    await expect(perdio.notas).toHaveValue(segunda);
    expect(hay(e)).toBe(`${medico2}|-|${primera}`);
    await perdio.guardar.click();
    await tarjeta(perdio).getByRole("button", { name: "Guardar los dos" }).click();
    await listo(perdio);
    expect(hay(e)).toBe(`${medico2}|-|${primera} / ${segunda}`);

    // 3 y 4. El cirujano. Además le cambian el tiempo de sala mientras escribe: no estorba.
    poner(e, null, null);
    [ana, beto] = await abrir();
    await beto.cirujano.selectOption({ label: medico3 });
    await beto.notas.fill("Con intensificador");
    await ana.cirujano.selectOption({ label: medico2 });
    await ana.guardar.click();
    await listo(ana);
    const jefe = await clienteJefe(e.j);
    const { error } = await jefe.schema("app").rpc("fn_ms_duracion", {
      p_programacion: e.prog.rosa,
      p_version: null,
      p_duracion_min: 100,
    } as never);
    expect(error).toBeNull();
    await expect(beto.notas).toHaveValue("Con intensificador");
    await beto.guardar.click();
    const c = tarjeta(beto);
    await expect(c.getByRole("heading", { name: "El cirujano ya cambió" })).toBeVisible();
    await expect(c.locator("[data-choque-renglon=ahora]")).toContainText(medico2);
    await expect(c.locator("[data-choque-renglon=tuyo]")).toContainText(
      "Al abrir decía sin asignar",
    );
    await capturar(beto.page, `choque-cirujano-${nombre}`);
    expect(hay(e)).toBe(`${medico2}|-|-`);
    await c.getByRole("button", { name: `Poner ${medico3}` }).click();
    await listo(beto);
    expect(hay(e)).toBe(`${medico3}|-|Con intensificador`);
    await cerrar();
  });

  test(`${nombre}: con el interruptor apagado, queda lo último, como antes`, async ({
    browser,
  }) => {
    const { e, abrir, cerrar } = await dosPersonas(browser, false);
    poner(e, null, null);
    const [ana, beto] = await abrir();
    await ana.notas.fill("Nota de Ana");
    await beto.pedirSangre();
    await ana.guardar.click();
    await listo(ana);
    await beto.guardar.click();
    await listo(beto);
    expect(hay(e)).toBe("-|2O-|-");
    await cerrar();
  });
}
