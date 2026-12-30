import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import { entrarJefe, fecha, quieto, sembrarMiServicio } from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * El rango de la semana («11–17 ene», «28 dic–3 ene») va en un solo renglón, dentro del mes o cruzando de mes y de año,
 * en los encabezados de Mi servicio y de la mesa y en la hoja de la junta. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);

/** Los rangos a la vista que ocupan más de un renglón, y cuántos hay. */
const rangos = (page: Page) =>
  page.evaluate(() => {
    const r = { hay: 0, partidos: [] as string[] };
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode())
      for (const m of (n.textContent ?? "").matchAll(
        /\d+(\s[a-z]{3})?\s?\u2060?–\u2060?\s?\d+\s[a-z]{3}\b/g,
      )) {
        const x = document.createRange();
        x.setStart(n, m.index);
        x.setEnd(n, m.index + m[0].length);
        const cajas = [...x.getClientRects()].filter((c) => c.width > 0 && c.height > 0);
        if (!cajas.length) continue;
        r.hay++;
        if (cajas.some((c) => Math.abs(c.top - cajas[0].top) > cajas[0].height / 2))
          r.partidos.push(m[0]);
      }
    return r;
  });

test("a 360, 390 y 430 px, y en computadora", async ({ browser }) => {
  const e = await sembrarMiServicio();
  psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
        values ('${e.unidadId}', '${e.servicioId}', '${e.jefePersonal}', '${e.servicioId}') on conflict do nothing`);
  const primera = (cond: string) =>
    fecha(
      psql(
        `select min(d)::date from generate_series('${e.lunes}'::date, '${e.lunes}'::date + 400, '7 days') d where ${cond}`,
      ),
    );
  const semanas = {
    corta: primera("extract(month from d) = extract(month from d + interval '6 days')"),
    "cruza de mes": primera(
      "extract(month from d) <> extract(month from d + interval '6 days') and extract(year from d) = extract(year from d + interval '6 days')",
    ),
    "cruza de año": primera("extract(year from d) <> extract(year from d + interval '6 days')"),
  };
  for (const lunes of Object.values(semanas))
    psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
          select '${e.unidadId}', '${e.servicioId}', j.id, '${lunes}'::date, daterange('${lunes}'::date, '${lunes}'::date + 7),
                 now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
            from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
          on conflict (unidad_id, junta_id, dia_junta) do nothing`);
  const page = await (await browser.newContext()).newPage();
  await entrarJefe(page, e.j);
  for (const [cual, lunes] of Object.entries(semanas))
    for (const width of [360, 390, 430, 1000, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const mirar = async (donde: string, minimo = 1) => {
        await quieto(page);
        const r = await rangos(page);
        expect.soft(r.partidos, `${donde}, ${cual}, ${width} px`).toEqual([]);
        expect
          .soft(r.hay, `${donde}, ${cual}, ${width} px: hay rango`)
          .toBeGreaterThanOrEqual(minimo);
        expect
          .soft(
            (await colisiones(page)).filter((x) => x.includes("–")),
            `${donde}, ${cual}, ${width} px`,
          )
          .toEqual([]);
      };
      await page.goto(`/quirofano?vista=semana&fecha=${lunes}`);
      await expect(
        page.locator("[data-ms='tablero'], [data-ms-vista='semana']").first(),
      ).toBeVisible({
        timeout: 30_000,
      });
      // En el teléfono, el encabezado de la semana dice el mes; el rango solo sale en computadora.
      await mirar("Mi servicio", width < 1000 ? 0 : 1);
      await page.goto(
        `/quirofano/colegiada?semana=${lunes}&vista=${width < 1000 ? "dia" : "semana"}&dia=${lunes}`,
      );
      if (width >= 1000) {
        await expect(page.locator("[data-mesa]")).toBeVisible({ timeout: 30_000 });
        await mirar("Mesa");
        continue;
      }
      const junta = page.locator('[data-momento="carga"]');
      await expect(junta).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(junta);
      await junta.click();
      await expect(page.getByRole("dialog")).toContainText("reparte");
      await mirar("Junta");
    }
});
