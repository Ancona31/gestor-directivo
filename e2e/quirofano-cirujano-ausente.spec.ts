import { randomUUID } from "node:crypto";
import { expect as esperar, test, type Page } from "@playwright/test";
import {
  capturar,
  chip,
  clave,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { recortes } from "./apoyo/recortes";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, idDe, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Programar o mover la cirugía de un médico de vacaciones (1506): se avisa si tiene suplente o falta conseguirlo, y sí se
 * deja, con los mismos toques. En «Mi servicio» y en la colegiada, en computadora y en teléfono. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });
const expect = esperar.configure({ timeout: 20_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

const aviso = (page: Page) => page.locator("[role='status'].vidrio");
const donde = (cx: string) =>
  psql(`select coalesce(string_agg(sala_id || '|' || fecha || '|' || turno || '|' || espacio, ','), '')
          from public.programaciones_quirofano where cirugia_id = '${uuid(cx)}' and liberada_en is null`);

/** Su primer médico de base opera a Rosa y a María, y falta todo el día 2. */
async function deVacaciones(e: Escenario) {
  const medico = uuid(await idDe(e.servicioId, e.j.medicos[0]));
  const suplente = uuid(await idDe(e.servicioId, e.j.medicos[1]));
  const ausencia = randomUUID();
  psql(`update public.cirugias set cirujano_id = '${medico}' where id in ('${uuid(e.cx.rosa)}', '${uuid(e.cx.maria)}');
        insert into public.ausentismos (id, unidad_id, servicio_id, personal_id, tipo, desde, hasta)
        values ('${ausencia}', '${e.unidadId}', '${e.servicioId}', '${medico}', 'vacaciones', '${e.dia(2)}', '${e.dia(3)}')`);
  return { ausencia, suplente, medico: e.j.medicos[0], cubre: e.j.medicos[1] };
}

for (const [nombre, viewport] of [
  ["computadora", { width: 1280, height: 800 }],
  ["teléfono", { width: 390, height: 844 }],
] as const) {
  const telefono = viewport.width < 700;
  test(`${nombre}: en «Mi servicio», al moverla a sus vacaciones avisa y se queda`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const e = await sembrarMiServicio();
    const v = await deVacaciones(e);
    await entrarJefe(page, e.j);
    const mover = async (desde: number, hasta: number, espacio: number) => {
      await page.goto(
        `/quirofano?vista=${telefono ? "dia" : "semana"}&fecha=${telefono ? e.dia(desde) : e.lunes}`,
      );
      await expect(chip(page, e.prog.rosa)).toBeVisible();
      await esperarHidratacion(chip(page, e.prog.rosa));
      await chip(page, e.prog.rosa).click();
      await page.getByRole("dialog").getByRole("button", { name: "Mover", exact: true }).click();
      if (telefono)
        await page
          .locator(`[data-dia="${e.dia(hasta)}"]`)
          .first()
          .click();
      await page
        .locator(`[data-ms-libre='${clave(e.sala1, e.dia(hasta), "matutino", espacio)}']`)
        .click();
    };
    await mover(1, 2, 1);
    await expect(aviso(page)).toContainText(
      `${v.medico} está de vacaciones ese día y no tiene suplente. Considera conseguir uno para esa fecha.`,
    );
    await expect.poll(() => donde(e.cx.rosa)).toBe(clave(e.sala1, e.dia(2), "matutino", 1));
    await capturar(page, `ausente-mi-servicio-${nombre}`);
    expect(await recortes(page, "[role='status'].vidrio")).toEqual([]);

    // Ya con suplente, dice quién.
    psql(`update public.ausentismos set suplente_id = '${v.suplente}' where id = '${v.ausencia}'`);
    await mover(2, 3, 1);
    await expect(aviso(page)).toContainText(
      `${v.medico} está de vacaciones ese día. Su suplente es ${v.cubre}.`,
    );
    await capturar(page, `ausente-con-suplente-${nombre}`);
  });

  test(`${nombre}: en la colegiada, igual`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const e = await sembrarMiServicio();
    const v = await deVacaciones(e);
    psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
          select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date,
                 daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
                 now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
            from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
          on conflict (unidad_id, junta_id, dia_junta) do update
            set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);
    const jefa = (await clienteJefe(e.j)).schema("app");
    const s4 = await jefa.rpc("fn_guardar_sala", {
      p_sala: null,
      p_datos: { nombre: "Sala 4", turnos: ["matutino", "vespertino"] },
      p_version: null,
    } as never);
    expect(s4.error).toBeNull();
    const sala4 = uuid(String(s4.data));
    const puesta = await jefa.rpc("fn_mesa_apartar", {
      p_ref_tipo: "cirugia",
      p_ref_id: e.cx.maria,
      p_sala: sala4,
      p_fecha: e.dia(1),
      p_turno: "matutino",
      p_espacio: 1,
      p_completo: false,
      p_forzar: false,
      p_clave: randomUUID(),
    } as never);
    expect(puesta.error).toBeNull();
    const id = uuid(
      String((puesta.data as unknown as { programacion_id: string }).programacion_id),
    );
    await entrarJefe(page, e.j);
    await page.goto(
      `/quirofano/colegiada?semana=${e.lunes}&vista=${telefono ? "dia" : "semana"}&dia=${e.dia(1)}`,
    );
    const suya = page.locator(`[data-programacion='${id}']`).filter({ visible: true }).first();
    await expect(suya).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(suya);
    await suya.click();
    await page.getByRole("dialog").getByRole("button", { name: "Mover", exact: true }).click();
    if (telefono) {
      await page.locator(`[data-tira-actual] [data-dia="${e.dia(2)}"]`).click();
      await page
        .locator(`[data-qt-celda="${sala4}|${e.dia(2)}|matutino"] [data-tipo="mas"]`)
        .first()
        .click();
    } else
      await page
        .locator(`[data-ms-soltar="espacio|${sala4}|${e.dia(2)}|matutino|1"] button[data-libre]`)
        .click();
    await expect(aviso(page)).toContainText(
      `${v.medico} está de vacaciones ese día y no tiene suplente. Considera conseguir uno para esa fecha.`,
    );
    await expect.poll(() => donde(e.cx.maria)).toBe(clave(sala4, e.dia(2), "matutino", 1));
    await capturar(page, `ausente-colegiada-${nombre}`);
    expect(await recortes(page, "[role='status'].vidrio")).toEqual([]);
  });
}
