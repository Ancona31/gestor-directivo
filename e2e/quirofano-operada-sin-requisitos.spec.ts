import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  capturar,
  clienteJefe,
  entrarJefe,
  externa,
  quieto,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { haySupabase, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Una cirugía ya operada no tiene requisitos por cumplir (1484): en la mesa y en «Mi servicio», en
 * computadora y en teléfono, su ficha no enseña requisitos ni avisos del protocolo, aunque sus estudios
 * ya hayan vencido, y la mesa no ofrece decidir ni moverla. Sin operar, todo eso sí sale. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ actionTimeout: 15_000 });

let e: Escenario;
const p: Record<"mesa" | "propia", { cx: string; prog: string }> = {
  mesa: { cx: "", prog: "" },
  propia: { cx: "", prog: "" },
};

async function poner(rpc: string, d: Record<string, unknown>) {
  const { data, error } = await (
    await clienteJefe(e.j)
  )
    .schema("app")
    .rpc(rpc as never, d as never);
  if (error) throw new Error(`${rpc}: ${error.message}`);
  return uuid(String((data as { programacion_id: string }).programacion_id));
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  e = await sembrarMiServicio();
  psql(`insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
        select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', 1, 'matutino', 'colegiada'
         where not exists (select from public.sala_semana_tipo x
                            where x.sala_id = '${e.sala3}' and x.dia_semana = 1 and x.turno = 'matutino');
        insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date, daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, dia_junta) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);
  p.mesa.cx = uuid(externa(e, "pedro"));
  p.mesa.prog = await poner("fn_mesa_apartar", {
    p_ref_tipo: "cirugia",
    p_ref_id: p.mesa.cx,
    p_sala: e.sala3,
    p_fecha: e.dia(0),
    p_turno: "matutino",
    p_espacio: 1,
    p_clave: randomUUID(),
  });
  p.propia.cx = uuid(externa(e, "karla"));
  p.propia.prog = await poner("fn_ms_programar", {
    p_ref_tipo: "cirugia",
    p_ref_id: p.propia.cx,
    p_sala: e.sala1,
    p_fecha: e.dia(0),
    p_turno: "vespertino",
    p_espacio: 1,
    p_festivo_ok: true,
  });
  psql(`update public.solicitudes_externa
           set labs_fecha = current_date - 400, vpo_fecha = current_date - 400, vpa_fecha = current_date - 400
         where cirugia_id in ('${p.mesa.cx}', '${p.propia.cx}')`);
});

const estado = (cual: "programada" | "realizada") =>
  psql(`begin; set local session_replication_role = replica;
        update public.cirugias set estado = '${cual}' where id in ('${p.mesa.cx}', '${p.propia.cx}'); commit`);

async function ficha(page: Page, ruta: string, prog: string) {
  await page.goto(`${ruta}?vista=dia&semana=${e.lunes}&dia=${e.dia(0)}&fecha=${e.dia(0)}`);
  const chip = page
    .locator(`button[data-programacion='${prog}'], [data-ms-chip='${prog}']`)
    .first();
  await expect(chip).toBeVisible({ timeout: 30_000 });
  await quieto(page);
  await chip.click({ position: { x: 30, y: 30 } });
  const d = page.getByRole("dialog");
  await expect(d).toBeVisible();
  return d;
}
const DECIDIR = /^(Se queda|Cambiar por otra|Liberar|Liberar espacio|Mover|A la cola)$/;

async function abrir(browser: Browser, width: number) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    hasTouch: width < 700,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await entrarJefe(page, e.j);
  return { ctx, page };
}

for (const ancho of [1280, 390])
  test(`a ${ancho}: operada, ni requisitos ni avisos del protocolo`, async ({ browser }) => {
    const { ctx, page } = await abrir(browser, ancho);
    for (const [ruta, prog, cual] of [
      ["/quirofano/colegiada", p.mesa.prog, "mesa"],
      ["/quirofano", p.propia.prog, "mi-servicio"],
    ] as const) {
      estado("programada");
      let d = await ficha(page, ruta, prog);
      await expect(d.getByText("Valoración de anestesia").first()).toBeVisible();
      if (cual === "mesa") await expect(d).toContainText("Ya no está lista");
      await capturar(page, `operada-antes-${cual}-${ancho}`);

      estado("realizada");
      d = await ficha(page, ruta, prog);
      await expect(d).toContainText(cual === "mesa" ? "Clavícula" : "Muñeca");
      await expect(d).not.toContainText(
        /Requisitos|Valoración|Laboratorios|incompleto|no está lista/i,
      );
      if (cual === "mesa") await expect(d.getByRole("button", { name: DECIDIR })).toHaveCount(0);
      await capturar(page, `operada-${cual}-${ancho}`);
      const chip = page
        .locator(`button[data-programacion='${prog}'], [data-ms-chip='${prog}']`)
        .first();
      await expect(chip).not.toHaveAccessibleName(/lista|incompleto|Valoración/i);
    }
    await ctx.close();
  });
