import { randomUUID } from "node:crypto";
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
import { esperarHidratacion } from "./apoyo/reposo";
import { pacienteEn } from "./apoyo/salidas";
import { haySupabase, idDe, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Los donadores que cuenta Piso (1515), junto a los de Quirófano: en los detalles de la cola, en los requisitos de la cirugía y en la
 * mesa de la colegiada. Computadora y teléfono. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });
const expect = esperar.configure({ timeout: 20_000 });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

type Jefa = Awaited<ReturnType<typeof clienteJefe>>;

/** Uno de Piso: se le pidieron 2 donadores y llegó 1. */
async function conDonadores(e: Escenario, jefa: Jefa, nombre: string, cama: string) {
  const { estanciaId } = await pacienteEn(
    {
      servicioId: e.servicioId,
      unidadId: e.unidadId,
      residente: e.j.residente,
      medicos: await Promise.all(
        e.j.medicos.map(async (m) => ({ id: await idDe(e.servicioId, m), nombre: m })),
      ),
      sufijo: randomUUID().slice(0, 6),
    },
    { nombre, cama, protocolo: true, ingresoHaceHoras: 50 },
  );
  const app = jefa.schema("app");
  const pide = await app.rpc("fn_crear_pendiente", {
    p_estancia: estanciaId,
    p_tipo: "donadores",
    p_descripcion: "Donadores ficticios",
    p_datos: { escrito: true, paquetes: 2 },
  });
  expect(pide.error).toBeNull();
  const llega = await app.rpc("fn_registrar_donadores", {
    p_pendiente: pide.data!.id,
    p_llegaron: 1,
  });
  expect(llega.error).toBeNull();
  return uuid(estanciaId);
}

/** Esa cirugía es de ese paciente de Piso. */
const ligar = (cirugia: string, estancia: string) =>
  psql(`begin; set local session_replication_role = replica;
        update public.cirugias set estancia_id = '${estancia}' where id = '${uuid(cirugia)}'; commit;`);

const enPiso = (page: Page) =>
  page.locator("[data-donadores-piso]").filter({ visible: true }).first();

for (const [nombre, viewport] of [
  ["computadora", { width: 1280, height: 800 }],
  ["teléfono", { width: 390, height: 844 }],
] as const) {
  const telefono = viewport.width < 700;
  test(`${nombre}: en «Mi servicio», la cola y la ficha dicen lo que cuenta Piso`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const e = await sembrarMiServicio();
    const jefa = await clienteJefe(e.j);
    const enCola = await conDonadores(e, jefa, "Rufino Canul Dzib", "309");
    const sin = await jefa
      .schema("app")
      .rpc("fn_programar_sin_protocolo", { p_estancia: enCola, p_motivo: "indicacion" });
    expect(sin.error).toBeNull();
    ligar(e.cx.rosa, await conDonadores(e, jefa, "Rosa Ficticia Uc", "310"));
    await entrarJefe(page, e.j);

    await page.goto(
      `/quirofano?vista=${telefono ? "dia" : "semana"}&fecha=${telefono ? e.dia(1) : e.lunes}`,
    );
    await esperarHidratacion(chip(page, e.prog.rosa));
    await chip(page, e.prog.rosa).click();
    await expect(enPiso(page)).toHaveText("En Piso · Donadores: 1 de 2");
    await enPiso(page).scrollIntoViewIfNeeded();
    expect(await recortes(page, "[data-donadores-piso]")).toEqual([]);
    await capturar(page, `donadores-ficha-${nombre}`);
    await page.keyboard.press("Escape");
    await expect(enPiso(page)).toBeHidden();

    if (telefono) await page.getByRole("button", { name: /^Por programar/ }).click();
    else await abrirCola(page, "piso");
    await page.locator(`[data-ms-detalles='${enCola}']`).filter({ visible: true }).first().click();
    await expect(page.locator(`[data-ms-detalles-de='${enCola}']`)).toContainText(
      "Se pidieron 2 paquetes · en Piso, 1 de 2",
    );
    await capturar(page, `donadores-cola-${nombre}`);
  });

  test(`${nombre}: en la mesa de la colegiada, igual`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const e = await sembrarMiServicio();
    const jefa = await clienteJefe(e.j);
    psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
          select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date,
                 daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
                 now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
            from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
          on conflict (unidad_id, junta_id, dia_junta) do update
            set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);
    const app = jefa.schema("app");
    const s4 = await app.rpc("fn_guardar_sala", {
      p_sala: null,
      p_datos: { nombre: "Sala 4", turnos: ["matutino", "vespertino"] },
      p_version: null,
    } as never);
    expect(s4.error).toBeNull();
    const puesta = await app.rpc("fn_mesa_apartar", {
      p_ref_tipo: "cirugia",
      p_ref_id: e.cx.maria,
      p_sala: uuid(String(s4.data)),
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
    ligar(e.cx.maria, await conDonadores(e, jefa, "María Ficticia Ek", "311"));
    await entrarJefe(page, e.j);
    await page.goto(
      `/quirofano/colegiada?semana=${e.lunes}&vista=${telefono ? "dia" : "semana"}&dia=${e.dia(1)}`,
    );
    const suya = page.locator(`[data-programacion='${id}']`).filter({ visible: true }).first();
    await expect(suya).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(suya);
    await suya.click();
    await expect(enPiso(page)).toHaveText("En Piso · Donadores: 1 de 2");
    await enPiso(page).scrollIntoViewIfNeeded();
    expect(await recortes(page, "[data-donadores-piso]")).toEqual([]);
    await capturar(page, `donadores-colegiada-${nombre}`);
  });
}
