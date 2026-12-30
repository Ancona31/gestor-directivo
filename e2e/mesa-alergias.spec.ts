import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { abierta, icono, marca, revisar, tocar } from "./apoyo/alergias";
import { cajaVisible } from "./apoyo/caja-visible";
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
 * Las alergias en la mesa de la colegiada (opción aprobada por Ángel, dic-2026: en la esquina, con los
 * avisos; en el teléfono, a la derecha de las iniciales). Solo en las del servicio de quien mira. Con lo
 * más apretado (iniciales largas, cirugías cortas, etiquetas y avisos), de 360 a 1440: nada cambia de
 * lugar ni se encima. Arrastrar desde la burbuja mueve la cirugía y tocar fuera solo la cierra.
 * Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(300_000);
test.use({ actionTimeout: 15_000 });
test.describe.configure({ mode: "serial" });

const TODAS = ["Penicilina", "Metamizol", "Medio de contraste yodado"];
const AJENA = "Alergia ficticia del servicio vecino";
const LARGO = "María Guadalupe Concepción Ángeles Hernández Ficticia Montejo Uc";

let e: Escenario;
let ajena = "";
const p: Record<string, string> = {};

async function apartar(cx: string, dia: number, turno: string, lugar: number, minutos: number) {
  psql(`insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, duracion_min)
        values ('${e.unidadId}', '${e.servicioId}', 'cirugia', '${cx}', '${e.sh}', ${minutos})
        on conflict do nothing`);
  const { data, error } = await (await clienteJefe(e.j)).schema("app").rpc("fn_mesa_apartar", {
    p_ref_tipo: "cirugia",
    p_ref_id: cx,
    p_sala: e.sala3,
    p_fecha: e.dia(dia),
    p_turno: turno,
    p_espacio: lugar,
    p_clave: randomUUID(),
  } as never);
  if (error) throw new Error(`apartar: ${error.message}`);
  return uuid(String((data as { programacion_id: string }).programacion_id));
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  e = await sembrarMiServicio();
  psql(`insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
        select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', d, t::public.turno_quirurgico, 'colegiada'
          from generate_series(1, 5) d, unnest(array['matutino', 'vespertino']) t
         where not exists (select from public.sala_semana_tipo x
                            where x.sala_id = '${e.sala3}' and x.dia_semana = d and x.turno::text = t);
        insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date, daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, dia_junta) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);
  p.tiene = await apartar(externa(e, "pedro"), 0, "matutino", 1, 45);
  p.sinDato = await apartar(externa(e, "karla"), 0, "matutino", 2, 45);
  p.ninguna = await apartar(externa(e, "maria"), 0, "vespertino", 1, 45);
  p.nino = await apartar(externa(e, "rosa"), 2, "matutino", 1, 45);
  p.espera = await apartar(externa(e, "jose"), 2, "matutino", 2, 45);
  const paciente = (prog: string) =>
    `(select c.paciente_id from public.cirugias c join public.programaciones_quirofano x on x.cirugia_id = c.id where x.id = '${prog}')`;
  psql(`update public.pacientes set alergias = '{${TODAS.map((x) => `"${x}"`).join(",")}}'
         where id in (${paciente(p.tiene)}, ${paciente(p.nino)});
        update public.pacientes set sin_alergias_conocidas = true where id = ${paciente(p.ninguna)};
        update public.pacientes set nombre_completo = '${LARGO}'
         where id in (${paciente(p.sinDato)}, ${paciente(p.nino)}, ${paciente(p.espera)});
        update public.solicitudes_externa set edad = 9
         where cirugia_id = (select cirugia_id from public.programaciones_quirofano where id = '${p.nino}');
        update public.cirugias set requiere_material = true
         where id in (select cirugia_id from public.programaciones_quirofano where id in ('${p.nino}', '${p.sinDato}'));
        update public.programaciones_quirofano set autorizacion = 'por_autorizar', forzada = true where id = '${p.espera}'`);
  // Otro servicio con Argus en el mismo hospital; y la prueba deja de moderar.
  const [otro, anfitrion] = [randomUUID(), randomUUID()];
  psql(`insert into public.servicios (id, unidad_id, nombre, clave)
          values ('${otro}', '${e.unidadId}', 'Servicio vecino ficticio', 'vecino-ficticio'),
                 ('${anfitrion}', '${e.unidadId}', 'Anfitrión ficticio', 'anfitrion-ficticio');
        update public.servicios_hospital set servicio_argus_id = '${otro}'
         where unidad_id = '${e.unidadId}' and abreviatura = 'CG' and quitado_en is null;
        update privado.colegiada_anfitrion set servicio_id = '${anfitrion}' where unidad_id = '${e.unidadId}'`);
  const pa = uuid(
    psql(`insert into public.pacientes (unidad_id, servicio_id, nss, agregado, nombre_completo, alergias)
          values ('${e.unidadId}', '${otro}', '9700000001', '1M1980OR', 'Vecino Ajeno Ficticio', '{"${AJENA}"}') returning id`),
  );
  const cx = uuid(
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, origen, estado, procedimiento_planeado_cie9,
            procedimiento_planeado_texto)
          values ('${e.unidadId}', '${otro}', '${pa}', 'externa', 'programada', '45.73', 'Hemicolectomía ajena') returning id`),
  );
  ajena = uuid(
    psql(`insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha,
            turno, inicio, fin, cirugia_id, estado, espacio, origen, colocada_en)
          select '${e.unidadId}', '${otro}', h.id, '${e.sala3}', '${e.dia(0)}', 'vespertino',
            ('${e.dia(0)}'::timestamp + interval '16 hours') at time zone app.zona_horaria_unidad('${e.unidadId}'),
            ('${e.dia(0)}'::timestamp + interval '17 hours') at time zone app.zona_horaria_unidad('${e.unidadId}'),
            '${cx}', 'propuesta', 2, 'apartado', now()
            from public.servicios_hospital h
           where h.unidad_id = '${e.unidadId}' and h.servicio_argus_id = '${otro}' and h.quitado_en is null
          returning id`),
  );
});

const tarjeta = (page: Page, id: string) => page.locator(`button[data-programacion='${id}']`);
const donde = (id: string) =>
  psql(
    `select fecha || '|' || turno from public.programaciones_quirofano where id = '${uuid(id)}' and liberada_en is null`,
  );

async function abrir(
  browser: Browser,
  width: number,
  esquema: "light" | "dark" = "light",
  tactil = width < 700,
) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    hasTouch: tactil,
    colorScheme: esquema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  await entrarJefe(page, e.j);
  return { ctx, page };
}
async function mesa(page: Page, vista: string) {
  await page.goto(`/quirofano/colegiada?vista=${vista}&semana=${e.lunes}&dia=${e.dia(0)}`);
  await expect(tarjeta(page, p.tiene)).toBeVisible({ timeout: 30_000 });
  await quieto(page);
}

for (const ancho of [360, 390, 1024, 1280, 1440])
  test(`a ${ancho}: en su esquina, sin mover ni tapar nada`, async ({ browser }) => {
    for (const esquema of ["light", "dark"] as const) {
      const { ctx, page } = await abrir(browser, ancho, esquema);
      for (const vista of ["semana", "dia", ...(ancho < 700 ? ["mes"] : [])]) {
        await mesa(page, vista);
        for (const [id, estado, etiqueta] of [
          [p.tiene, "tiene", `Alergia: ${TODAS.join(", ")}`],
          [p.sinDato, "sin-dato", "Alergias: sin dato"],
          // Externo: lo dicho antes no vale como contestado.
          [p.ninguna, "por-confirmar", "Por confirmar: Sin alergias conocidas"],
        ]) {
          await expect(marca(tarjeta(page, id))).toHaveAttribute("data-alergias", estado);
          await expect(tarjeta(page, id)).toHaveAccessibleName(new RegExp(etiqueta));
        }
        await expect(tarjeta(page, ajena).locator(".aqx")).toHaveCount(0);
        await revisar(page, `${ancho} · ${vista} · ${esquema}`, vista === "semana" ? 6 : 3);
        await capturar(page, `mesa-${vista}-${ancho}-${esquema}`);
        if (vista !== "dia") continue;
        await page.goto(`/quirofano/colegiada?vista=dia&semana=${e.lunes}&dia=${e.dia(2)}`);
        await expect(tarjeta(page, p.nino)).toBeVisible({ timeout: 30_000 });
        await revisar(page, `${ancho} · día apretado · ${esquema}`, 2);
        await capturar(page, `mesa-dia-apretado-${ancho}-${esquema}`);
        await tarjeta(page, p.nino).click({ position: { x: 30, y: 40 } });
        const ficha = page.getByRole("dialog");
        await expect(marca(ficha)).toHaveAttribute("data-alergias", "tiene");
        await revisar(page, `${ancho} · detalle · ${esquema}`, 1);
        await tocar(page, icono(ficha));
        await expect(abierta(page)).toContainText("Medio de contraste yodado");
        await capturar(page, `mesa-ficha-${ancho}-${esquema}`);
        await page.keyboard.press("Escape");
        await expect(ficha).toBeVisible();
      }
      await ctx.close();
    }
  });

for (const ancho of [1280, 390])
  test(`a ${ancho}: tocar fuera solo la cierra; arrastrar desde ella mueve la cirugía`, async ({
    browser,
  }) => {
    const { ctx, page } = await abrir(browser, ancho);
    await mesa(page, "semana");
    await tocar(page, icono(tarjeta(page, p.tiene)));
    for (const x of TODAS) await expect(abierta(page)).toContainText(x);
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    const otra = tarjeta(page, p.sinDato).locator(".mesa-bl-proc, .qt-tar-p");
    await tocar(page, otra);
    await expect(abierta(page)).toHaveCount(0);
    await page.waitForTimeout(500);
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await tocar(page, otra);
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(0);

    await tocar(page, icono(tarjeta(page, p.tiene)));
    await expect(abierta(page)).toHaveCount(1);
    const antes = donde(p.tiene);
    const b = await cajaVisible(icono(tarjeta(page, p.tiene)));
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    if (ancho > 700) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 12, y + 8, { steps: 4 });
      await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
      await expect(abierta(page)).toHaveCount(0);
      const libre = await cajaVisible(
        page.locator(`[data-ms-soltar^='espacio|${e.sala3}|${e.dia(0)}|vespertino|']`).last(),
      );
      await page.mouse.move(libre.x + libre.width / 2, libre.y + 12, { steps: 12 });
      await expect(page.locator("[data-ms-fantasma]")).toContainText("Cabe");
      await page.mouse.up();
      await expect.poll(() => donde(p.tiene)).toBe(`${e.dia(0)}|vespertino`);
      await expect(marca(tarjeta(page, p.tiene))).toHaveAttribute("data-alergias", "tiene");
      await expect(page.locator("dialog[open]")).toHaveCount(0);
    } else {
      const cdp = await ctx.newCDPSession(page);
      const dedo = (type: "touchStart" | "touchEnd") =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : [{ x, y }],
        });
      await dedo("touchStart");
      await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
      await expect(abierta(page)).toHaveCount(0);
      await dedo("touchEnd");
      await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(0);
      await page.waitForTimeout(500);
      await expect(abierta(page)).toHaveCount(0);
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      expect(donde(p.tiene)).toBe(antes);
    }
    await ctx.close();
  });

test("la del otro servicio: ni burbuja en su detalle ni el dato en el navegador", async ({
  browser,
}) => {
  const { ctx, page } = await abrir(browser, 1280);
  const cuerpos: Promise<string>[] = [];
  page.on("response", (r) => {
    if (/html|x-component|json/.test(r.headers()["content-type"] ?? ""))
      cuerpos.push(
        Promise.race([
          r.text().catch(() => ""),
          new Promise<string>((ya) => setTimeout(() => ya(""), 20_000)),
        ]),
      );
  });
  await mesa(page, "dia");
  await tarjeta(page, ajena).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog").locator(".aqx")).toHaveCount(0);
  await page.waitForTimeout(1_500);
  const todo = (await Promise.all(cuerpos)).join("\n");
  expect(todo).toContain("Hemicolectomía ajena");
  expect(todo).toContain("Metamizol");
  expect(todo).not.toContain(AJENA);
  await ctx.close();
});
