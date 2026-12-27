import { expect as esperar, test, type Page } from "@playwright/test";
import {
  capturar,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { recortes } from "./apoyo/recortes";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * «Reprogramar» una suspendida desde la mesa de la colegiada (1567), en computadora y a 390 px: se llega con ella tomada,
 * se pone con un toque y deja de estar suspendida; «Deshacer» la regresa como estaba. Si algo la detiene no se toma y se
 * dice qué; si ya no está por programar, también. Datos ficticios; todo es de la semana que viene.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });
const expect = esperar.configure({ timeout: 20_000 });

test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** El hospital con la carga de la semana que viene abierta y la de Rosa recién suspendida. */
async function sembrar(): Promise<Escenario> {
  const e = await sembrarMiServicio();
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${e.unidadId}', '${e.servicioId}', j.id, s, daterange(s, s + 7), now() - interval '1 hour',
               now() + interval '1 day', now() + interval '27 hours'
          from public.colegiada_juntas j, (select '${e.lunes}'::date as s) x
         where j.unidad_id = '${e.unidadId}' and j.quitada_en is null limit 1
        on conflict (unidad_id, junta_id, semana) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en,
              cerrada_en = null, cerrada_por = null`);
  const jefe = await clienteJefe(e.j);
  // Una sala para todos: las de Mi servicio son propias, y la mesa no aparta ahí.
  const nueva = await jefe.schema("app").rpc("fn_guardar_sala", {
    p_sala: null as unknown as string,
    p_datos: { nombre: "Sala 4", turnos: ["matutino", "vespertino"] },
    p_version: null as unknown as number,
  });
  expect(nueva.error).toBeNull();
  const { error } = await jefe.schema("app").rpc("fn_suspender", {
    p_cirugia: e.cx.rosa,
    p_tipo: "suspendida",
    p_causa: "falta_insumos",
    p_que_falta: "Conseguir la placa",
  } as never);
  expect(error).toBeNull();
  return e;
}
const estado = (cx: string) =>
  psql(`select c.estado || '|' || (select count(*) from public.programaciones_quirofano p
                                    where p.cirugia_id = c.id and p.liberada_en is null)
          from public.cirugias c where c.id = '${uuid(cx)}'`);
const enLaBarra = (page: Page) => new URL(page.url()).searchParams.has("programar");
const llegar = (page: Page, cx: string) => page.goto(`/quirofano/colegiada?programar=${cx}`);

for (const [equipo, viewport] of [
  ["computadora", { width: 1440, height: 900 }],
  ["teléfono", { width: 390, height: 844 }],
] as const)
  test.describe(equipo, () => {
    test.use({ viewport, hasTouch: equipo === "teléfono" });
    const tel = equipo === "teléfono";
    const tomada = (page: Page) =>
      page.locator(tel ? "[data-tomada]" : "[data-mesa-banda='tomada']").filter({ visible: true });
    /** El primer lugar libre de una sala de la colegiada. */
    const libre = (page: Page) =>
      page
        .locator(tel ? '[data-tipo="mas"]' : "button[data-libre][data-cabe='si']")
        .filter({ visible: true })
        .first();

    test("llega tomada, se pone y deshacer la regresa a suspendida", async ({ page }) => {
      const e = await sembrar();
      const antes = estado(e.cx.rosa);
      expect(antes).toBe("suspendida|0");
      await entrarJefe(page, e.j);
      await llegar(page, e.cx.rosa);
      await expect(tomada(page)).toHaveCount(1);
      await expect(tomada(page)).toContainText("R.M.K.");
      await expect.poll(() => enLaBarra(page)).toBe(false);
      await capturar(page, `reprogramar-tomada-${equipo}`);
      await libre(page).click();
      await expect.poll(() => estado(e.cx.rosa)).toBe("programada|1");
      await expect(tomada(page)).toHaveCount(0);
      const abiertas = () =>
        psql(`select count(*) from public.cirugia_suspensiones
               where cirugia_id = '${e.cx.rosa}' and resuelta_en is null`);
      expect(abiertas()).toBe("0");
      // En la computadora la mesa no tiene «Deshacer»: hasta aquí llega.
      if (!tel) return;
      await page.locator("[data-deshacer]").click();
      await expect.poll(() => estado(e.cx.rosa)).toBe(antes);
      expect(abiertas()).toBe("1");
    });

    test("en la cola dice que está suspendida, y se puede tomar de ahí", async ({ page }) => {
      const e = await sembrar();
      await entrarJefe(page, e.j);
      await page.goto("/quirofano/colegiada");
      if (tel) await page.locator("[data-abrir-cola]").click();
      else await page.getByRole("button", { name: "Abrir el panel" }).click();
      const dicho = page
        .locator("[data-suspendida]")
        .filter({ visible: true, hasText: "Conseguir la placa" })
        .first();
      await expect(dicho).toContainText(/^Suspendida .* · Falta: Conseguir la placa$/);
      await capturar(page, `reprogramar-cola-${equipo}`);
      if (!tel) return;
      expect(await recortes(page, "[data-hoja-colas]")).toEqual([]);
      await page.locator(`[data-cola="${e.cx.rosa}"]`).click();
      await expect(tomada(page)).toHaveCount(1);
    });

    test("si algo la detiene, no se toma y dice qué; si ya no está, también", async ({ page }) => {
      const e = await sembrar();
      psql(
        `update public.solicitudes_externa set vpa_fecha = current_date - 400 where cirugia_id = '${e.cx.rosa}'`,
      );
      await entrarJefe(page, e.j);
      await llegar(page, e.cx.rosa);
      const hoja = page.getByRole("dialog").filter({ visible: true });
      await expect(hoja).toContainText("Conseguir la placa");
      await expect(hoja).toContainText(/falta:? valoración de anestesia/i);
      await expect(tomada(page)).toHaveCount(0);
      await capturar(page, `reprogramar-detenida-${equipo}`);
      expect(estado(e.cx.rosa)).toBe("suspendida|0");

      // La que ya se operó no se ofrece.
      await llegar(page, e.cx.operada);
      await expect(page.getByText("Esa cirugía ya no está por programar").first()).toBeVisible();
      await expect(tomada(page)).toHaveCount(0);
    });
  });
