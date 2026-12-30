import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  capturar,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Una cirugía recién programada para hoy se deshace desde su aviso (1489), en «Mi servicio» (computadora y
 * teléfono) y en la mesa de la colegiada (teléfono). Al irse el aviso, «Deshacer» deja de ofrecerla y ella
 * se queda en su lugar. Datos ficticios.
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
          from public.colegiada_juntas j, app.lunes_de('${hoy}'::date) l where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, dia_junta) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);
});

const viva = (cx: string) =>
  psql(`select count(*) from public.programaciones_quirofano
         where cirugia_id = '${uuid(cx)}' and liberada_en is null and fecha = '${hoy}'`);

/** La programa para hoy dos veces: una se deshace desde el aviso; la otra se queda. */
async function comprobar(
  page: Page,
  cx: string,
  poner: () => Promise<void>,
  barra: Locator,
  nombre: string,
) {
  const aviso = page.locator("[role='status'], [role='alert']").getByRole("button", {
    name: "Deshacer",
    exact: true,
  });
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
        async () => {
          await page
            .locator(`[data-qt-celda="${e.sala3}|${hoy}|matutino"] [data-tipo="mas"]`)
            .first()
            .click();
          await page
            .getByRole("dialog", { name: "¿A quién pones?" })
            .locator(`[data-item-cola="${cx}"]`)
            .click();
        },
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
