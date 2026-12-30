import { expect, test, type Page } from "@playwright/test";
import {
  abrirSemana,
  chip,
  entrarJefe,
  quieto,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { cajaVisible } from "./apoyo/caja-visible";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Con una cirugía levantada, en «Mi servicio» y en la mesa de la colegiada, la pantalla no se mueve
 * sola: lo que cambia otra persona y la recarga por versión nueva esperan, y se hacen al soltarla.
 * Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const enMesa = (page: Page, id: string) => page.locator(`[data-chip][data-programacion="${id}"]`);

async function levantar(page: Page, id: string, donde: "mi servicio" | "mesa") {
  const l = donde === "mesa" ? enMesa(page, id) : chip(page, id);
  await l.scrollIntoViewIfNeeded();
  await quieto(page);
  const b = await cajaVisible(l);
  await page.mouse.move(b.x + 40, b.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, b.y + 26, { steps: 4 });
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
}

for (const donde of ["mi servicio", "mesa"] as const)
  test.describe(donde, () => {
    test.use({ viewport: { width: 1366, height: 900 } });

    async function abrir(page: Page, e: Escenario): Promise<string> {
      await entrarJefe(page, e.j);
      if (donde === "mi servicio") {
        await abrirSemana(page, e);
        return e.prog.luis;
      }
      // La sala de la colegiada abre sus turnos: ahí está la del servicio.
      psql(`insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
            select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', d, 'matutino', 'colegiada'
              from generate_series(1, 5) d on conflict do nothing;
            insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
            select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date, daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
                   now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
              from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
            on conflict (unidad_id, junta_id, dia_junta) do update
              set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);
      const id = uuid(
        psql(`select programacion_actual_id from public.cirugias where id = '${e.cx.colegiada}'`),
      );
      await page.goto(`/quirofano/colegiada?semana=${e.lunes}`);
      await expect(page.locator("[data-mesa][data-modo-panel]")).toBeVisible({ timeout: 30_000 });
      await expect(enMesa(page, id)).toHaveAttribute("data-ms-arrastrable", /^chip:/);
      return id;
    }

    test("lo que cambia otra persona espera a que se suelte", async ({ page }) => {
      const e = await sembrarMiServicio();
      const id = await abrir(page, e);
      const complemento = (t: string) =>
        psql(`update public.cirugias set procedimiento_planeado_texto = '${t}'
                where id = (select cirugia_id from public.programaciones_quirofano where id = '${id}');
              update public.programaciones_quirofano set programada_en = programada_en where id = '${id}'`);
      const l = donde === "mesa" ? enMesa(page, id) : chip(page, id);
      // Quieta, la pantalla en vivo lo pinta sola.
      complemento("Cambio uno");
      await expect(l).toContainText("Cambio uno", { timeout: 20_000 });
      await levantar(page, id, donde);
      complemento("Cambio dos");
      // Más que la ráfaga, el sondeo y el reintento.
      await page.waitForTimeout(6_000);
      await expect(l).toContainText("Cambio uno");
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await expect(l).toContainText("Cambio dos", { timeout: 5_000 });
    });

    test("la recarga por versión nueva espera a que se suelte", async ({ page }) => {
      const e = await sembrarMiServicio();
      const id = await abrir(page, e);
      await levantar(page, id, donde);
      await page.evaluate(() => ((window as unknown as { misma: boolean }).misma = true));
      const misma = () =>
        page.evaluate(() => (window as unknown as { misma?: boolean }).misma === true);
      await page.evaluate(() => window.dispatchEvent(new Event("gestor:version-nueva")));
      await page.waitForTimeout(4_000);
      expect(await misma()).toBe(true);
      await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await expect.poll(() => misma().catch(() => true), { timeout: 10_000 }).toBe(false);
    });
  });
