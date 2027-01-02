import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  abrirCola,
  abrirSemana,
  capturar,
  chip,
  clave,
  clienteJefe,
  entrarJefe,
  quieto,
  recargar,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { recortes } from "./apoyo/recortes";
import { conRelojDeLaOficial, ponerHora } from "./apoyo/reloj-oficial";
import {
  crearEnlacePersona,
  haySupabase,
  ipDePrueba,
  motivoSinSupabase,
  psql,
} from "./apoyo/supabase";
import { esperarHidratacion } from "./apoyo/reposo";
import { quitarSesion } from "./apoyo/sesion";
import { cajaVisible } from "./apoyo/caja-visible";

/**
 * S6 · «Mi servicio» por bloques, todo junto (datos ficticios; la semana que viene):
 *  1. Ficha: cirujano, sangre y notas se cambian ahí; «Poner código» directo; sobreviven a volver a la
 *     cola. El engrane lleva a «Salas y horario».
 *  2. Teléfono (390) y plegable (820): arrastrar con el dedo de la cola a un «+», mover y reordenar; la
 *     lista sigue desplazándose; prestar, «Deshacer» y recuperar.
 *  3. Configuración: cambiar los chips vuelve la sala de la colegiada (y al revés) y se refleja en «Mi
 *     servicio» y en la mesa.
 *  4. Una sala fija de antes con cirugías de otro servicio: «Prestado a …» en lectura; nada se pierde.
 *  5. Semana, Día y Mes a 1440, 820 y 390 con préstamos y ofrecidos: sin recortes, encimados ni
 *     desplazamiento de lado.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });
test.describe.configure({ mode: "serial" });

let e: Escenario;
test.beforeAll(async () => {
  conRelojDeLaOficial();
  e = await sembrarMiServicio();
  // Nada depende del día ni de la hora en que corra. El reloj de la oficial, en jueves: la franja de liberar
  // solo sale si al día siguiente hay cirugías.
  ponerHora(e.unidadId, e.dia(-4), "10:00");
  // La junta, mañana. Con la de fábrica (jueves a mediodía), un jueves la prueba caería con la junta en sesión,
  // cuando ya no se puede prestar. Si la tarea de cada minuto ya abrió la suya, se quita con su candado.
  psql(`select pg_advisory_xact_lock(hashtextextended('colegiada_ciclos:${e.unidadId}', 0));
        delete from public.colegiada_ciclos where unidad_id = '${e.unidadId}';
        insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select j.unidad_id, j.servicio_id, j.id, '${e.lunes}', daterange('${e.lunes}', '${e.dia(7)}'),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null`);
});

async function abrir(browser: Browser, ancho: number, alto: number, esquema?: "light" | "dark") {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: alto },
    hasTouch: ancho < 1000,
    colorScheme: esquema,
    extraHTTPHeaders: { "x-forwarded-for": ipDePrueba() },
  });
  ctx.setDefaultTimeout(15_000);
  const page = await ctx.newPage();
  await entrarJefe(page, e.j);
  return { ctx, page };
}

async function acabado(page: Page, donde: string) {
  await quieto(page);
  const lado = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(lado, `${donde}: la página se desplaza de lado`).toBeLessThanOrEqual(0);
  expect(await recortes(page, "[data-ms]"), `${donde}: recortes`).toEqual([]);
  expect(await colisiones(page), `${donde}: encimados`).toEqual([]);
}

/** El dedo: aprieta `desde` medio segundo, va a `hasta` y suelta. */
async function dedo(page: Page, desde: string, hasta: string, antesDeSoltar?: () => Promise<void>) {
  const cdp = await page.context().newCDPSession(page);
  const centro = async (sel: string) => {
    const b = await cajaVisible(page.locator(sel).first());
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const tocar = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  await page.locator(desde).first().scrollIntoViewIfNeeded();
  await quieto(page);
  const a = await centro(desde);
  await tocar("touchStart", a.x, a.y);
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(1);
  // La hoja de la cola (si venía de ahí) termina de irse.
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  const b = await centro(hasta);
  for (let i = 1; i <= 12; i++)
    await tocar("touchMove", a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12);
  await expect(page.locator(hasta).first()).toHaveAttribute("data-ms-encima", "ok");
  await antesDeSoltar?.();
  await tocar("touchEnd");
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(0);
  await cdp.detach();
}

const vivo = (cx: string) =>
  psql(`select coalesce(string_agg(fecha || '|' || turno || '|' || espacio, ','), '')
          from public.programaciones_quirofano where cirugia_id = '${uuid(cx)}' and liberada_en is null`);

test("Ficha: cirujano, sangre y notas; «Poner código»; engrane a Salas y horario", async ({
  browser,
}) => {
  const { ctx, page } = await abrir(browser, 1440, 900);
  await abrirSemana(page, e);
  await chip(page, e.prog.ana).click();
  const ficha = page.getByRole("dialog", { name: /Ana Sofía/ });
  await expect(ficha.locator("[data-ms-datos]")).toContainText("Sangre");
  await ficha.locator("[data-ms-cambiar-datos]").click();
  await ficha.getByRole("switch", { name: "Requiere sangre" }).click();
  await ficha
    .getByRole("group", { name: "Tipo de sangre" })
    .getByRole("button", { name: "O−", exact: true })
    .click();
  await ficha.getByRole("textbox", { name: "Notas" }).fill("Torre de artroscopia");
  await ficha.getByRole("combobox").selectOption({ index: 1 });
  await capturar(page, "ficha-1440-editar");
  await ficha.locator("[data-ms-guardar-datos]").click();
  await expect(ficha.locator("[data-ms-datos]")).toContainText("2 paquetes O−");
  await expect(ficha.locator("[data-ms-datos]")).toContainText("Torre de artroscopia");
  await capturar(page, "ficha-1440");
  await page.keyboard.press("Escape");

  // Sin código (una de antes de pedirlo): se pone desde su ficha.
  psql(`update public.cirugias set procedimiento_planeado_cie9 = null where id = '${e.cx.rosa}'`);
  await recargar(page, chip(page, e.prog.rosa));
  await chip(page, e.prog.rosa).click();
  const rosa = page.getByRole("dialog", { name: /Rosa May/ });
  await rosa.getByRole("button", { name: "Poner código" }).click();
  const op = rosa.locator("[data-codigo-operacion]");
  await op.getByRole("combobox").fill("79.35");
  await op.locator('[role="option"][data-codigo="79.35"]').first().click();
  await op.getByRole("textbox", { name: /Complemento/ }).fill("Hombro izquierdo de prueba");
  const dx = rosa.locator("[data-codigo-diagnostico]");
  if (await dx.isVisible()) {
    await dx.getByRole("combobox").fill("S42.2");
    await dx.locator('[role="option"]').first().click();
    await dx.getByRole("textbox", { name: /Complemento/ }).fill("Fractura de prueba");
  }
  await rosa.locator("[data-guardar-codigo]").click();
  await expect(rosa.locator("[data-ms-aviso='codigo']")).toHaveCount(0);
  await expect(rosa).toContainText("79.35");
  await page.keyboard.press("Escape");

  await page.locator("[data-ms-configuracion]").click();
  await expect(page).toHaveURL(/\/configuracion\/quirofano\/salas$/);
  await expect(page.getByRole("heading", { name: "Horario del hospital" })).toBeVisible();
  await ctx.close();
});

test("Teléfono 390: el dedo programa, mueve y reordena; la lista se desplaza; prestar y Deshacer", async ({
  browser,
}) => {
  const { ctx, page } = await abrir(browser, 390, 844);
  const mar = e.dia(1);
  await page.goto(`/quirofano?vista=dia&fecha=${mar}`);
  await expect(page.locator(`[data-ms-vista-dia="${mar}"]`)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-ms='tablero']")).toHaveCount(0);
  // Un toque que se mueve es desplazar, no arrastrar.
  const cdp = await ctx.newCDPSession(page);
  await page.setViewportSize({ width: 390, height: 520 });
  await quieto(page);
  // El dedo empieza dentro del calendario, mida lo que mida lo de arriba.
  const lista = await cajaVisible(page.locator("[data-qt-calendario]"));
  await cdp.send("Input.synthesizeScrollGesture", {
    x: 200,
    y: Math.round(lista.y + lista.height - 24),
    yDistance: -160,
  });
  expect(await page.locator("[data-qt-calendario]").evaluate((x) => x.scrollTop)).toBeGreaterThan(
    20,
  );
  await expect(page.locator("body[data-ms-arrastrando]")).toHaveCount(0);
  await page.locator("[data-qt-calendario]").evaluate((x) => x.scrollTo(0, 0));
  await page.setViewportSize({ width: 390, height: 844 });

  // De la cola (una hoja) a un «+».
  await page.locator("[data-boton-por-programar]").click();
  const cola = page.getByRole("dialog", { name: "Por programar" });
  await cola.locator("[data-ms-pestana='externa']").click();
  const k1 = clave(e.sala1, mar, "matutino", 1);
  const k2 = clave(e.sala1, mar, "matutino", 2);
  await dedo(
    page,
    `[data-ms-arrastrable='cola:${e.cx.pedro}']`,
    `[data-ms-soltar='espacio|${k1}']`,
    () => capturar(page, "dedo-390"),
  );
  await expect.poll(() => vivo(e.cx.pedro)).toBe(`${mar}|matutino|1`);
  await expect(page.locator("[data-ms-chip]", { hasText: "Pedro Ek" })).toBeVisible();
  // Otra, por toques, y se reordenan con el dedo.
  await page.locator(`[data-ms-libre='${k2}']`).click();
  const elegir = page.getByRole("dialog", { name: "¿A quién pones?" });
  await elegir.locator("[data-ms-pestana='externa']").click();
  await elegir.locator(`[data-ms-cola-item="${e.cx.karla}"]`).click();
  await expect.poll(() => vivo(e.cx.karla)).toBe(`${mar}|matutino|2`);
  await expect(page.locator("[data-ms-chip]", { hasText: "Karla Puc" })).toBeVisible();
  // Ya confirmada: mientras dice «Guardando» no se levanta.
  await expect(page.locator("[data-ms-guardando]")).toHaveCount(0, { timeout: 15_000 });
  await dedo(
    page,
    `[data-ms-arrastrable^='chip:']:has-text("Karla Puc")`,
    `[data-ms-soltar^='orden|']:has-text("Pedro Ek")`,
  );
  await expect.poll(() => vivo(e.cx.karla)).toBe(`${mar}|matutino|1`);
  await expect(page.locator("[data-ms-chip]").first()).toContainText("Karla Puc");
  await page.locator("[data-ms-deshacer]").click();
  await expect.poll(() => vivo(e.cx.karla)).toBe(`${mar}|matutino|2`);
  await expect(page.locator("[data-ms-chip]").nth(1)).toContainText("Karla Puc");
  // Mover a la tarde.
  await dedo(
    page,
    `[data-ms-arrastrable^='chip:']:has-text("Karla Puc")`,
    `[data-ms-soltar='espacio|${clave(e.sala1, mar, "vespertino", 1)}']`,
  );
  await expect.poll(() => vivo(e.cx.karla)).toBe(`${mar}|vespertino|1`);
  await acabado(page, "390 Día");
  await capturar(page, "390-dia");
  // Prestar el espacio de la tarde que queda; «Deshacer» lo recupera; se vuelve a prestar y se recupera.
  const prestar = async () => {
    await page.locator(`[data-ms-libre='${clave(e.sala1, mar, "vespertino", 2)}']`).click();
    await page.getByRole("dialog").getByRole("button", { name: "Prestar este espacio" }).click();
    await expect(page.locator("[data-ms-prestado][data-estado='libre']")).toBeVisible();
  };
  await prestar();
  await page.locator("[data-ms-deshacer]").click();
  await expect(page.locator("[data-ms-prestado]")).toHaveCount(0);
  await prestar();
  await page.locator("[data-ms-prestado]").click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await acabado(page, "390 ficha del préstamo");
  await capturar(page, "390-prestado");
  await page.getByRole("dialog").getByRole("button", { name: "Recuperar" }).click();
  await expect(page.locator("[data-ms-prestado]")).toHaveCount(0);
  // La ficha, con lo mismo que en escritorio.
  await page.locator("[data-ms-chip]", { hasText: "Pedro Ek" }).click();
  await expect(page.getByRole("dialog").locator("[data-ms-datos]")).toContainText("Cirujano");
  await capturar(page, "390-ficha");
  await ctx.close();
});

test("Plegable 820: el dedo mueve entre días en la Semana, con días enteros a la vista", async ({
  browser,
}) => {
  const { ctx, page } = await abrir(browser, 820, 1100);
  await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
  const rejilla = page.locator("[data-ms-semana-rejilla]");
  await expect(rejilla).toBeVisible({ timeout: 30_000 });
  await acabado(page, "820 Semana");
  // Ningún día partido por el borde derecho.
  const partidos = await rejilla.evaluate((r) => {
    const c = r.getBoundingClientRect();
    return [...r.querySelectorAll(".mst-rj-dia")].filter((d) => {
      const b = d.getBoundingClientRect();
      return b.left < c.right - 2 && b.right > c.right + 2;
    }).length;
  });
  expect(partidos).toBe(0);
  await dedo(
    page,
    `[data-ms-arrastrable='chip:${e.prog.luis}']`,
    `[data-ms-soltar='espacio|${clave(e.sala1, e.dia(1), "vespertino", 2)}']`,
    () => capturar(page, "dedo-820"),
  );
  await expect.poll(() => vivo(e.cx.luis)).toBe(`${e.dia(1)}|vespertino|2`);
  await page.locator("[data-ms-deshacer]").click();
  await expect.poll(() => vivo(e.cx.luis)).toBe(`${e.dia(0)}|matutino|2`);
  await ctx.close();
});

test("Configuración: los chips vuelven la sala de la colegiada y al revés, en los dos tableros", async ({
  browser,
}) => {
  const { ctx, page } = await abrir(browser, 1440, 900);
  const sala2 = page.locator('article[data-sala="Sala 2"]');
  await page.goto("/configuracion/quirofano/salas");
  await expect(sala2.locator("[data-etiqueta-sala]")).toContainText("Sala propia de");
  await sala2.getByRole("button", { name: "Todos" }).click();
  await expect(sala2.locator("[data-etiqueta-sala]")).toContainText("Sala de la colegiada");
  await abrirSemana(page, e);
  await expect(page.locator(`[data-ms-sala='${e.sala2}']`)).toHaveCount(0);
  // Lo que ya estaba ahí sigue: ahora, en la franja «En la colegiada».
  await expect(page.locator("[data-ms='tablero']")).toContainText("Rosa May");
  await page.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.dia(2)}`);
  await expect(page.locator("[data-mesa-rejilla]")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(`a[data-mi-servicio][aria-label^="Sala 2, "]`)).toHaveCount(0);
  await expect(page.locator("[data-mesa-configuracion]")).toHaveAttribute(
    "href",
    /\/configuracion\/quirofano\/colegiada/,
  );
  // De regreso.
  await page.goto("/configuracion/quirofano/salas");
  await sala2.getByRole("button", { name: /^TyO \(|^ORT \(/ }).click();
  await expect(sala2.locator("[data-etiqueta-sala]")).toContainText("Sala propia de");
  await abrirSemana(page, e);
  await expect(page.locator(`[data-ms-sala='${e.sala2}']`)).toBeVisible();
  await expect(chip(page, e.prog.rosa)).toBeVisible();
  await page.goto(`/quirofano/colegiada?semana=${e.lunes}&vista=dia&dia=${e.dia(2)}`);
  await expect(page.locator(`a[data-mi-servicio][aria-label^="Sala 2, "]`).first()).toBeVisible();
  await ctx.close();
});

test("Una sala fija de antes con otro servicio adentro, préstamos y ofrecidos: todo a la vista y nada se encima", async ({
  browser,
}) => {
  // La de Cirugía general ya estaba en la Sala 1 cuando se volvió propia (conversión de 1200/1230).
  const cg = uuid(
    psql(
      `select id from public.servicios_hospital where unidad_id = '${e.unidadId}' and abreviatura = 'CG'`,
    ),
  );
  const pend = uuid(
    psql(`insert into public.colegiada_pendientes (unidad_id, servicio_id, servicio_hospital_id, anotada_por,
            paciente_nombre, nss, agregado, edad, diagnostico_cie10, diagnostico_texto, procedimiento_cie9,
            procedimiento_texto, cirujano_nombre, duracion_min)
          values ('${e.unidadId}', '${e.servicioId}', '${cg}', '${e.jefePersonal}', 'Paula Ficticia Uc', '9811223344',
            '1F1980OR', 44, 'K80.2', 'Litiasis vesicular ficticia', '51.23', 'Colecistectomía ficticia',
            'Dr. Prueba', 120) returning id`),
  );
  psql(`insert into public.mesa_cirugia_datos (unidad_id, servicio_id, ref_tipo, ref_id, servicio_hospital_id, vpo, vpa, labs)
        values ('${e.unidadId}', '${e.servicioId}', 'pendiente', '${pend}', '${cg}', true, true, true);
        insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date, daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, dia_junta) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en;
        -- Como estaba en staging: fija de Ortopedia con sus chips en «Todos».
        update public.salas set admite = 'todos' where id = '${e.sala1}';
        update public.sala_servicios_permitidos set anulado_en = now() where sala_id = '${e.sala1}' and anulado_en is null`);
  const jue = e.dia(3);
  const jefe = await clienteJefe(e.j);
  const { error: eApartar } = await jefe.schema("app").rpc("fn_mesa_apartar", {
    p_ref_tipo: "pendiente",
    p_ref_id: pend,
    p_sala: e.sala1,
    p_fecha: jue,
    p_turno: "matutino",
    p_espacio: 1,
    p_duracion_min: 120,
  } as never);
  expect(eApartar).toBeNull();
  psql(`select app.ms_convertir_fijas('${e.unidadId}')`);
  expect(JSON.parse(psql(`select app.ms_heredar_ajenas('${e.unidadId}')`))).toMatchObject({
    heredadas: 1,
  });
  for (const [salaId, d, turno, completo] of [
    [e.sala1, jue, "vespertino", true],
    [e.sala2, e.dia(2), "matutino", false],
  ] as const) {
    const { error } = await jefe.schema("app").rpc("fn_ms_prestar", {
      p_sala: salaId,
      p_fecha: d,
      p_turno: turno,
      p_completo: completo,
      p_clave: randomUUID(),
    } as never);
    expect(error).toBeNull();
  }
  const { error } = await jefe
    .schema("app")
    .rpc("fn_ms_ofrecer", { p_sala: e.sala2, p_ofrecer: true } as never);
  expect(error).toBeNull();

  for (const [ancho, alto] of [
    [1440, 900],
    [820, 1100],
    [390, 844],
  ] as const)
    for (const esquema of ancho === 820 ? (["light"] as const) : (["light", "dark"] as const)) {
      const { ctx, page } = await abrir(browser, ancho, alto, esquema);
      for (const vista of ["semana", "dia", "mes"]) {
        await page.goto(`/quirofano?vista=${vista}&fecha=${jue}`);
        await expect(page.locator(`[data-ms-vista='${vista}']`).first()).toBeVisible({
          timeout: 30_000,
        });
        if (vista !== "mes") {
          const tomado = page.locator("[data-ms-prestado][data-estado='tomado']").first();
          await expect(tomado).toContainText("Prestado a CG");
          await expect(tomado).not.toContainText("Paula");
          await expect(page.locator("[data-ms-ofrecido]").first()).toBeVisible();
        }
        await acabado(page, `${ancho} ${vista} ${esquema}`);
        await capturar(page, `${ancho}-${vista}-${esquema}`);
      }
      if (ancho === 1440) {
        await page.goto(`/quirofano?vista=semana&fecha=${jue}`);
        const tomado = page.locator("[data-ms-prestado][data-estado='tomado']").first();
        await esperarHidratacion(tomado);
        await tomado.click();
        await expect(page.getByRole("dialog")).toContainText("Lo apartó CG");
        await page.keyboard.press("Escape");
        await abrirCola(page, "externa");
        await capturar(page, `1440-cola-${esquema}`);
      }
      await ctx.close();
    }
  expect(
    psql(`select count(*) from public.programaciones_quirofano
           where servicio_hospital_id = '${cg}' and liberada_en is null`),
  ).toBe("1");
});

test("Festivo: pide confirmar; médico de base y residente solo ven (sin «+» ni cola que tomar)", async ({
  browser,
}) => {
  const { ctx, page } = await abrir(browser, 1440, 900);
  await page.goto(`/quirofano?vista=dia&fecha=${e.dia(4)}`);
  await page
    .locator(`[data-ms-libre='${clave(e.sala1, e.dia(4), "matutino", 1)}']`)
    .click({ timeout: 30_000 });
  await page.locator(`[data-ms-elegir='${e.cx.maria}']`).click();
  const festivo = page.getByRole("alertdialog");
  await expect(festivo).toContainText("Día ficticio");
  await festivo.getByRole("button", { name: "Cancelar" }).click();
  expect(vivo(e.cx.maria)).toBe("");
  await page.locator(`[data-ms-libre='${clave(e.sala1, e.dia(4), "matutino", 1)}']`).click();
  await page.locator(`[data-ms-elegir='${e.cx.maria}']`).click();
  await festivo.getByRole("button", { name: "Programar así" }).click();
  await expect.poll(() => vivo(e.cx.maria)).toBe(`${e.dia(4)}|matutino|1`);
  await page.locator("[data-ms-deshacer]").click();
  await expect.poll(() => vivo(e.cx.maria)).toBe("");

  for (const quien of [e.j.medicos[0], e.j.residente]) {
    await quitarSesion(page);
    await page.goto(`/e/${await crearEnlacePersona(e.servicioId, quien)}`);
    await expect(page).toHaveURL(/\/hoy$/);
    await page.goto(`/quirofano?vista=semana&fecha=${e.lunes}`);
    await expect(chip(page, e.prog.ana)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("button[data-ms-libre]")).toHaveCount(0);
    await expect(page.locator("[data-ms-arrastrable]")).toHaveCount(0);
    await expect(page.locator("[data-ms-configuracion]")).toHaveCount(0);
    await chip(page, e.prog.ana).click();
    await expect(page.getByRole("dialog").locator("[data-ms-datos]")).toBeVisible();
    await expect(page.locator("[data-ms-mover], [data-ms-cambiar-datos]")).toHaveCount(0);
    await acabado(page, quien);
  }
  await ctx.close();
});
