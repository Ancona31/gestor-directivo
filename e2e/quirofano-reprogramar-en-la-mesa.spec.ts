import { expect as esperar, test, type Page } from "@playwright/test";
import {
  abrirCola,
  capturar,
  chip,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { recortes } from "./apoyo/recortes";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * «Reprogramar» una suspendida desde la mesa de la colegiada (1455), en computadora y a 390 px: se llega con ella tomada,
 * se pone con un toque y deja de estar suspendida; quitarla de ese lugar, en la mesa o en Mi servicio, la regresa como estaba. Si algo la detiene no se toma y se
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
        on conflict (unidad_id, junta_id, dia_junta) do update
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
      if (tel) await page.locator("[data-deshacer]").click();
      else {
        // En la computadora la mesa no tiene «Deshacer»: lo hace «Liberar».
        await page.getByText("R.M.K.").filter({ visible: true }).first().click();
        await page.getByRole("button", { name: "Liberar espacio" }).click();
        await page
          .getByRole("alertdialog")
          .getByRole("button", { name: "Liberar", exact: true })
          .click();
      }
      await expect.poll(() => estado(e.cx.rosa)).toBe(antes);
      expect(abiertas()).toBe("1");
    });

    test("en Mi servicio, quitarle la fecha la regresa a Suspendidas y «Deshacer» la recoloca", async ({
      page,
    }) => {
      const e = await sembrar();
      // Con su diagnóstico del catálogo: sin él, al volver a ponerla se pide primero.
      psql(`update public.cirugias set diagnostico_cie10 = 'S42.2' where id = '${e.cx.rosa}'`);
      const suspensiones = () =>
        psql(`select string_agg(id || '|' || causa || '|' || registrada_en || '|' || (resuelta_en is null), ',')
                from public.cirugia_suspensiones where cirugia_id = '${e.cx.rosa}'`);
      const antes = suspensiones();
      const { data, error } = await (
        await clienteJefe(e.j)
      )
        .schema("app")
        .rpc("fn_ms_reprogramar", {
          p_cirugia: e.cx.rosa,
          p_sala: e.sala1,
          p_fecha: e.dia(1),
          p_turno: "vespertino",
          p_espacio: 1,
          p_festivo_ok: true,
        } as never);
      expect(error).toBeNull();
      const id = (data as unknown as { programacion_id: string }).programacion_id;
      await entrarJefe(page, e.j);
      await page.goto(`/quirofano?vista=dia&fecha=${e.dia(1)}`);
      await chip(page, id).click();
      if (tel) {
        await page.getByRole("button", { name: "A la cola: desprogramar" }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Desprogramar" }).click();
      } else await page.locator("[data-ms-desprogramar]").click();
      await expect(page.getByText(/volvió a «Suspendidas»/i).first()).toBeVisible();
      await expect.poll(() => estado(e.cx.rosa)).toBe("suspendida|0");
      expect(suspensiones()).toBe(antes);
      await capturar(page, `reprogramar-quitada-${equipo}`);
      await page.locator("[data-ms-deshacer]").filter({ visible: true }).click();
      await expect.poll(() => estado(e.cx.rosa)).toBe("programada|1");
      expect(suspensiones()).not.toBe(antes);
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
      // Solo la palabra, en el rojo de texto de Argus; también a oscuras y en «Mi servicio».
      const enRojo = async () => {
        const palabra = page.locator("[data-acento]").filter({ visible: true }).first();
        await expect(palabra).toHaveText("Suspendida");
        expect(
          await palabra.evaluate((x) => {
            const muestra = document.createElement("i");
            muestra.style.color = "var(--color-rojo-texto)";
            x.append(muestra);
            const rojo = getComputedStyle(muestra).color;
            muestra.remove();
            return (
              getComputedStyle(x).color === rojo &&
              getComputedStyle(x.parentElement!).color !== rojo
            );
          }),
        ).toBe(true);
      };
      await enRojo();
      await capturar(page, `reprogramar-cola-${equipo}`);
      await page.emulateMedia({ colorScheme: "dark" });
      await enRojo();
      await capturar(page, `reprogramar-cola-${equipo}-oscuro`);
      await page.emulateMedia({ colorScheme: "light" });
      if (!tel) return;
      expect(await recortes(page, "[data-hoja-colas]")).toEqual([]);
      await page.locator(`[data-cola="${e.cx.rosa}"]`).click();
      await expect(tomada(page)).toHaveCount(1);
    });

    test("en la cola de Mi servicio, «Suspendida» también va en rojo", async ({ page }) => {
      const e = await sembrar();
      await entrarJefe(page, e.j);
      await page.goto(`/quirofano?vista=dia&fecha=${e.dia(1)}`);
      if (tel) {
        await page.getByRole("button", { name: /^Por programar/ }).click();
        await page.locator("[data-ms-pestana='suspendidas']").click();
      } else {
        await expect(page.locator("[data-ms-tira-cola='suspendidas']")).toBeVisible();
        await abrirCola(page, "suspendidas");
      }
      const palabra = page.locator("[data-acento]").filter({ visible: true }).first();
      await expect(palabra).toHaveText("Suspendida");
      for (const tema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: tema });
        await capturar(page, `suspendida-mi-servicio-${equipo}-${tema}`);
      }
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
