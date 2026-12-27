import { expect, test, type Browser, type Page, type Route } from "@playwright/test";
import {
  cerrarTarjeta,
  entrarDosPersonas,
  sinEnVivo,
  tarjetaDeChoque,
  TAMANOS,
} from "./apoyo/dos-personas";
import { capturar, chip, clienteJefe, uuid, type Escenario } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Cirujano, sangre y notas de la misma cirugía entre dos personas (1361): la jefa y su suplente, cada quien en su
 * navegador, en computadora y a 390 px. Con el interruptor encendido solo en el hospital de la prueba:
 *  1. Datos distintos a la vez: se guardan los dos.  2. Las mismas notas a la vez: a quien llega después se le dice qué
 *  hay y no pierde lo que escribió.  3. El cirujano: «Poner» el suyo.  4. Que le cambien el tiempo de sala mientras escribe
 *  no estorba.
 *  5. Se pierde la respuesta, otra persona las cambia y se repite: nunca dice «guardado».
 * Y apagado, como antes: queda lo último y no hay aviso. Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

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
const tarjeta = (d: Datos) => tarjetaDeChoque(d.page);
const listo = (d: Datos) =>
  expect(d.datos).toHaveAttribute("data-ms-datos", "", { timeout: 20_000 });

for (const [nombre, viewport] of TAMANOS) {
  const dosPersonas = async (browser: Browser, activo: boolean) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, activo);
    return {
      e,
      abrir: () => Promise.all(paginas.map((p) => abrirDatos(p, e))) as Promise<[Datos, Datos]>,
      cerrar,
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
    // La X no guarda nada, y lo escrito sigue en la ficha.
    await cerrarTarjeta(perdio.page);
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

for (const [nombre, viewport] of [
  ["1280", { width: 1280, height: 800 }],
  ["390", { width: 390, height: 844 }],
] as const)
  for (const activo of [true, false])
    test(`${nombre}: se pierde la respuesta, otra persona cambia las notas y se repite (${activo ? "encendido" : "apagado"})`, async ({
      browser,
    }) => {
      const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, activo);
      poner(e, null, null);
      await sinEnVivo(paginas[0]);
      const ana = await abrirDatos(paginas[0], e);
      // La base guarda lo de Ana, pero ni esa respuesta ni las de revisar si quedó le llegan.
      const perder = async (ruta: Route) => {
        if (!ruta.request().headers()["next-action"]) return ruta.fallback();
        await ruta.fetch();
        return ruta.abort("connectionreset");
      };
      await ana.page.route("**/*", perder);
      await ana.notas.fill("Nota de Ana");
      await ana.guardar.click();
      const aviso = ana.datos.getByRole("alert");
      await expect(aviso).toContainText("Revisa si ya quedó", { timeout: 30_000 });
      expect(hay(e)).toBe("-|-|Nota de Ana");

      const beto = await abrirDatos(paginas[1], e);
      await expect(beto.notas).toHaveValue("Nota de Ana");
      await beto.notas.fill("Nota de Beto");
      await beto.guardar.click();
      await listo(beto);
      expect(hay(e)).toBe("-|-|Nota de Beto");

      // Vuelve la señal y Ana repite lo mismo, sin haber visto lo de Beto.
      await ana.page.unroute("**/*", perder);
      await ana.guardar.click();
      if (activo) {
        const t = tarjeta(ana);
        await expect(t.getByRole("heading", { name: "Alguien más ya lo escribió" })).toBeVisible();
        await expect(t.locator("[data-choque-renglon=ahora]")).toContainText("Nota de Beto");
        await expect(t.locator("[data-choque-renglon=tuyo]")).toContainText("Nota de Ana");
      } else await expect(aviso).toContainText("Cambió mientras tanto", { timeout: 20_000 });
      await capturar(ana.page, `repetir-${activo ? "encendido" : "apagado"}-${nombre}`);
      // No se dio por guardado: la ficha sigue editándose, con lo que escribió, y queda lo de Beto.
      await expect(ana.datos).toHaveAttribute("data-ms-datos", "editar");
      await expect(ana.notas).toHaveValue("Nota de Ana");
      await expect(ana.page.getByText(/guardad/i).filter({ visible: true })).toHaveCount(0);
      expect(hay(e)).toBe("-|-|Nota de Beto");
      // Ya se le dijo que cambió: volver a tocar guarda lo suyo sobre lo de ahora.
      if (!activo) {
        await ana.guardar.click();
        await listo(ana);
        expect(hay(e)).toBe("-|-|Nota de Ana");
      }
      await cerrar();
    });
