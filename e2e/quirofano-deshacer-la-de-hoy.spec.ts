import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import {
  capturar,
  entrarJefe,
  externa,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { esRelectura } from "./apoyo/red";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Una cirugía recién programada para hoy se deshace desde su aviso (1489), en «Mi servicio» (computadora y
 * teléfono) y en la mesa de la colegiada (teléfono). Al irse el aviso, «Deshacer» deja de ofrecerla y ella
 * se queda en su lugar. En la mesa, además, con la actualización lenta: el toque cuenta aunque caiga antes de que
 * termine. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });

let e: Escenario;
let hoy = "";
test.beforeAll(async () => {
  test.setTimeout(180_000);
  e = await sembrarMiServicio();
  hoy = psql(`select app.hoy_de_la_unidad('${e.unidadId}')`);
  // También en fin de semana; y la junta de esta semana, abierta para apartar.
  psql(`update public.salas set opera_fin_de_semana = true where unidad_id = '${e.unidadId}';
        delete from public.sala_semana_tipo where sala_id = '${e.sala3}';
        insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
        select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', d, 'matutino', 'colegiada' from generate_series(1, 7) d;
        insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${e.unidadId}', '${e.servicioId}', j.id, l, daterange(l, l + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j, app.lunes_de('${hoy}'::date) x, unnest(array[x, x + 7]) l where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, dia_junta) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);
});

const viva = (cx: string, fecha = hoy) =>
  psql(`select count(*) from public.programaciones_quirofano
         where cirugia_id = '${uuid(cx)}' and liberada_en is null and fecha = '${fecha}'`);

const elAviso = (page: Page) =>
  page.locator("[role='status'], [role='alert']").getByRole("button", {
    name: "Deshacer",
    exact: true,
  });

/** Aparta una de la cola en la mesa del teléfono. */
async function apartarEnLaMesa(page: Page, cx: string, fecha = hoy) {
  await page
    .locator(`[data-qt-celda="${e.sala3}|${fecha}|matutino"] [data-tipo="mas"]`)
    .first()
    .click();
  await page
    .getByRole("dialog", { name: "¿A quién pones?" })
    .locator(`[data-item-cola="${cx}"]`)
    .click();
}

async function enTelefono(browser: Browser) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 900 },
    hasTouch: true,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await entrarJefe(page, e.j);
  await page.goto(`/quirofano/colegiada?vista=dia&dia=${hoy}`);
  return { ctx, page };
}

/** La programa para hoy dos veces: una se deshace desde el aviso; la otra se queda. */
async function comprobar(
  page: Page,
  cx: string,
  poner: () => Promise<void>,
  barra: Locator,
  nombre: string,
) {
  const aviso = elAviso(page);
  await poner();
  await expect.poll(() => viva(cx)).toBe("1");
  await expect(aviso).toBeVisible();
  await capturar(page, `deshacer-hoy-${nombre}`);
  await aviso.click();
  await expect.poll(() => viva(cx)).toBe("0");
  await expect(page.getByText("Deshecho", { exact: true }).first()).toBeVisible();

  await poner();
  await expect.poll(() => viva(cx)).toBe("1");
  await expect(aviso).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(aviso).toHaveCount(0, { timeout: 15_000 });
  await expect(barra).toBeDisabled();
  await capturar(page, `deshacer-hoy-despues-${nombre}`);
  expect(viva(cx)).toBe("1");
}

for (const [nombre, ancho] of [
  ["mi-servicio", 1280],
  ["mi-servicio", 390],
  ["mesa", 390],
] as const)
  test(`${nombre} a ${ancho}: la recién programada para hoy se deshace solo desde su aviso`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      viewport: { width: ancho, height: 900 },
      hasTouch: ancho < 700,
      extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
      serviceWorkers: "block",
    });
    const page = await ctx.newPage();
    await entrarJefe(page, e.j);
    if (nombre === "mesa") {
      await page.goto(`/quirofano/colegiada?vista=dia&dia=${hoy}`);
      const cx = e.cx.pedro;
      await comprobar(
        page,
        cx,
        () => apartarEnLaMesa(page, cx),
        page.locator("[data-deshacer]"),
        `mesa-${ancho}`,
      );
    } else {
      await page.goto(`/quirofano?vista=dia&fecha=${hoy}`);
      const cx = ancho < 700 ? e.cx.karla : e.cx.maria;
      const libre = page.locator(`[data-ms-libre^='${e.sala1}|${hoy}|vespertino|']`).first();
      await comprobar(
        page,
        cx,
        async () => {
          await libre.click();
          if (ancho < 700)
            await page
              .getByRole("dialog")
              .getByRole("tab", { name: /^Externa/ })
              .click();
          await page
            .locator(ancho < 700 ? `[data-ms-cola-item="${cx}"]` : `[data-ms-elegir='${cx}']`)
            .last()
            .click();
        },
        page.locator("[data-ms-deshacer]").first(),
        `mi-servicio-${ancho}`,
      );
    }
    await ctx.close();
  });

for (const caso of ["se puede", "ya no se puede", "es de otra semana"] as const)
  test(`mesa a 390, tocando «Deshacer» mientras se actualiza: si ${caso}, lo hace o lo dice`, async ({
    browser,
  }) => {
    const cx = externa(e, "pedro");
    const { ctx, page } = await enTelefono(browser);
    const aviso = elAviso(page);
    let fecha = hoy;
    if (caso === "es de otra semana") {
      fecha = psql(`select '${hoy}'::date + 7`);
      await page.getByRole("button", { name: "Semana siguiente" }).click();
    }
    // Desde aquí, cada lectura de la página (y la de la otra semana, que va aparte) llega cuando la prueba la suelta.
    let soltar = () => {};
    const suelta = new Promise<void>((ok) => (soltar = ok));
    let detenidas = 0;
    await page.route("**/*", async (ruta) => {
      const r = ruta.request();
      if (esRelectura(r, "/quirofano/colegiada") || r.url().includes("/semanaDeLaMesa")) {
        detenidas++;
        await suelta;
      }
      await ruta.fallback().catch(() => {});
    });
    await apartarEnLaMesa(page, cx, fecha);
    await expect(aviso).toBeVisible();
    await expect.poll(() => detenidas).toBeGreaterThan(0);
    await aviso.click();
    await expect(aviso).toHaveCount(0);
    expect(viva(cx, fecha)).toBe("1");
    if (caso === "ya no se puede")
      psql(`update public.programaciones_quirofano set liberada_en = now(), liberada_motivo = 'anulada'
             where cirugia_id = '${uuid(cx)}' and liberada_en is null`);
    soltar();
    await expect(
      page.getByText(caso === "ya no se puede" ? "Ya no se puede deshacer" : "Deshecho", {
        exact: true,
      }),
    ).toBeVisible();
    await expect.poll(() => viva(cx, fecha)).toBe("0");
    await ctx.close();
  });
