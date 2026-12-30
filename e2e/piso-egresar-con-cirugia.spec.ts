import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { estancia, pacienteEn } from "./apoyo/salidas";
import { haySupabase, idDe, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Piso: egresar a un paciente con cirugía programada (1475, maqueta docs/maquetas/egresar-con-cirugia).
 *  1. Cancelar no cambia nada; con el motivo se egresa y se cancela; «Deshacer» la regresa a su lugar.
 *  2. Otra persona programa ahí antes de «Deshacer»: esa se queda y la del paciente pasa a por programar.
 *  3. En ambulancia que todavía no está: no se cancela nada, y al irse no se vuelve a preguntar el motivo; si su cirugía cambió, sí.
 *  4. Cambió mientras se veía: no se guarda y se enseña el día nuevo.
 *  5. Desde su ficha, la alerta sale sobre ella.
 *  6. Hoy, con la hora pasada y sin cerrar: manda a cerrarla. 7. Sin cirugía: el egreso de siempre.
 *  8 y 9. «Retirar por error» y «Anular ingreso» (1497): la misma tarjeta, qué se cancela y «Deshacer».
 * MS_CAPTURAS=<carpeta> guarda las pantallas. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(180_000);
test.use({ actionTimeout: 15_000, viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ context }) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": ipDePrueba() });
});

/** Un internado con su cirugía en la Sala 2 (propia): el lunes que viene a las 08:00, o hoy en el instante `inicio`. */
async function programado(
  e: Escenario,
  nombre: string,
  cama: string,
  inicio?: string,
  ingresoHaceHoras = 30,
) {
  const medicos = await Promise.all(
    e.j.medicos.map(async (n) => ({ id: await idDe(e.servicioId, n), nombre: n })),
  );
  const s = {
    servicioId: e.servicioId,
    unidadId: e.unidadId,
    residente: e.j.residente,
    medicos,
    sufijo: randomBytes(3).toString("hex"),
  };
  const id = uuid((await pacienteEn(s, { nombre, cama, ingresoHaceHoras })).estanciaId);
  const cx = uuid(
    psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen,
            procedimiento_planeado_cie9, procedimiento_planeado_texto, diagnostico_cie10, diagnostico_texto)
          select unidad_id, servicio_id, paciente_id, id, 'piso', '79.36', 'Placa de tobillo', 'S82.6', 'Fractura de tobillo'
            from public.estancias where id = '${id}' returning id`),
  );
  const cuando =
    inicio ??
    `('${e.dia(0)}'::timestamp + interval '8 hours') at time zone app.zona_horaria_unidad('${e.unidadId}')`;
  const fecha = inicio ? `app.hoy_de_la_unidad('${e.unidadId}')` : `'${e.dia(0)}'`;
  const prog = uuid(
    psql(`begin; select set_config('app.mesa_escribe', '1', true) is null;
          insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno, inicio, fin,
            cirugia_id, estado, espacio, hora_fija, programada_por)
          values ('${e.unidadId}', '${e.servicioId}', '${e.sh}', '${e.sala2}', ${fecha}, ${inicio ? "null" : "'matutino'"}, ${cuando},
            ${cuando} + interval '60 minutes', '${cx}', 'programada', ${inicio ? "null" : "1"}, ${inicio ? "true" : "false"},
            '${e.jefePersonal}') returning id; commit;`)
      .split("\n")
      .find((x) => /^[0-9a-f-]{36}$/.test(x)) ?? "",
  );
  psql(`update public.cirugias set estado = 'programada', programacion_actual_id = '${prog}' where id = '${cx}';
        select app.preparar_cirugia_interna('${cx}', ${fecha}) is null`);
  return { id, cx, prog, nombre };
}
/** «estado|¿tiene lugar?». */
const cirugia = (cx: string) =>
  psql(`select c.estado || '|' || exists (select from public.programaciones_quirofano p
          where p.cirugia_id = c.id and p.liberada_en is null) from public.cirugias c where c.id = '${cx}'`).trim();

const medio = (id: string) =>
  psql(`select egreso_medio from public.estancias where id = '${id}'`).trim();

const alerta = (page: Page) => page.locator("[data-prueba=alerta-cirugia-programada]");
const hoja = (page: Page) => page.locator("[data-prueba=hoja-egreso-con-cirugia]");
const egresado = (page: Page) => page.locator("[data-prueba=egresado-sin-cirugia]");
const deshecho = (page: Page) => page.locator("[data-prueba=egreso-deshecho]");

async function abrir(page: Page, id: string) {
  await page.goto(`/censo/${id}/egreso`);
  await expect(alerta(page)).toBeVisible({ timeout: 20_000 });
}
async function sana(page: Page, nombre: string) {
  // En el teléfono, el título del censo se anima con el desplazamiento y nunca «termina»: no se espera a que acabe.
  if (process.env.MS_CAPTURAS)
    await page.screenshot({
      path: `${process.env.MS_CAPTURAS}/${nombre}.png`,
      animations: "disabled",
    });
  expect(await colisiones(page), nombre).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    `${nombre}: sin desplazamiento lateral`,
  ).toBe(true);
}

for (const t of [
  { nombre: "1280", tamano: { width: 1280, height: 800 } },
  { nombre: "390", tamano: { width: 390, height: 844 } },
])
  test(`${t.nombre}: cancelar no cambia nada; egresar la cancela y deshacer la regresa a su lugar`, async ({
    page,
  }) => {
    await page.setViewportSize(t.tamano);
    const e = await sembrarMiServicio();
    const p = await programado(e, "Paciente Prueba Uno", "341");
    await entrarJefe(page, e.j);

    await abrir(page, p.id);
    await expect(alerta(page)).toContainText("Está programado para el");
    await expect(alerta(page)).toContainText("¿Cuál es el motivo del egreso?");
    await sana(page, `piso-72-${t.nombre}-alerta`);
    await alerta(page)
      .getByRole("button", { name: /^Cancelar/ })
      .click();
    await expect(alerta(page)).toBeHidden();
    expect(cirugia(p.cx)).toBe("programada|true");
    expect(await estancia(p.id)).toMatchObject({ egreso_tipo: null });

    // Dos toques: el motivo y confirmar.
    await abrir(page, p.id);
    await alerta(page).getByRole("button", { name: "Ya no se quiere operar" }).click();
    await expect(hoja(page)).toContainText("Al egresar se cancela");
    await expect(hoja(page)).toContainText("La sala queda libre");
    await sana(page, `piso-72-${t.nombre}-hoja`);
    await hoja(page).getByRole("button", { name: "Egresar y cancelar cirugía" }).click();
    await expect(egresado(page)).toContainText("Cancelada: ya no se quiere operar");
    await sana(page, `piso-72-${t.nombre}-egresado`);
    expect(cirugia(p.cx)).toBe("suspendida|false");
    expect(await estancia(p.id)).toMatchObject({ egreso_tipo: "alta" });

    await page.getByRole("button", { name: "Deshacer", exact: true }).click();
    await expect(deshecho(page)).toContainText("La cirugía regresó a su lugar");
    await expect(deshecho(page)).toContainText("Programado");
    await sana(page, `piso-72-${t.nombre}-regreso`);
    expect(cirugia(p.cx)).toBe("programada|true");
    await page.getByRole("dialog").getByRole("button", { name: "Listo", exact: true }).click();
    await expect(deshecho(page)).toHaveCount(0);
  });

test("otra persona programa en ese lugar antes de deshacer: esa se queda y la nuestra espera fecha", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Dos", "342");
  const otra = e.cx.karla;
  await entrarJefe(page, e.j);
  await abrir(page, p.id);
  await alerta(page).getByRole("button", { name: "Alta voluntaria" }).click();
  await hoja(page).getByRole("button", { name: "Egresar y cancelar cirugía" }).click();
  await expect(egresado(page)).toBeVisible();

  const jefe = await clienteJefe(e.j);
  const { error } = await jefe.schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "cirugia",
    p_ref_id: otra,
    p_sala: e.sala2,
    p_fecha: e.dia(0),
    p_turno: "matutino",
    p_espacio: 1,
  } as never);
  expect(error).toBeNull();

  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(deshecho(page)).toContainText("Su lugar ya se ocupó");
  await expect(deshecho(page)).toContainText("El jefe le da nueva fecha");
  await sana(page, "piso-72-ocupado");
  expect(cirugia(p.cx)).toBe("en_cola|false");
  expect(cirugia(otra)).toBe("programada|true");
});

test("en ambulancia que todavía no está: se queda en alta demorada y su cirugía sigue", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Tres", "343");
  await entrarJefe(page, e.j);
  await abrir(page, p.id);
  await alerta(page).getByRole("button", { name: "Ya no necesita cirugía" }).click();
  await hoja(page)
    .getByRole("button", { name: /^En ambulancia/ })
    .click();
  await hoja(page).getByRole("button", { name: "Hay que pedirla" }).click();
  await expect(hoja(page)).toContainText("Todavía no se cancela nada");
  await sana(page, "piso-72-ambulancia");
  await hoja(page).getByRole("button", { name: "Dejar en alta demorada" }).click();
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toBeVisible();
  expect(cirugia(p.cx)).toBe("programada|true");
  expect(await estancia(p.id)).toMatchObject({ egreso_tipo: null });

  // Se fue: directo a la hoja, con el motivo ya dicho y corregible. La mueven: se vuelve a avisar.
  await page.goto(`/censo/${p.id}/egreso?se_fue=1`);
  const resueltos = page.getByRole("button", { name: /^Ya se resolvieron/ });
  await resueltos.click({ timeout: 20_000 }); // «Solicitar ambulancia»: ningún egreso deja pendientes sin decidir.
  await expect(hoja(page)).toContainText("Ya no necesita cirugía");
  await expect(hoja(page)).toContainText("Ya se fue en ella");
  await expect(alerta(page)).toHaveCount(0);
  await sana(page, "piso-72-ya-se-fue");
  await hoja(page).getByRole("button", { name: "Cambiar motivo" }).click();
  await alerta(page).getByRole("button", { name: "Ya no se quiere operar" }).click();
  await expect(hoja(page)).toContainText("Ya no se quiere operar");
  const jefe = await clienteJefe(e.j);
  const { error } = await jefe.schema("app").rpc("fn_ms_mover", {
    p_programacion: p.prog,
    p_version: null,
    p_sala: e.sala2,
    p_fecha: e.dia(2),
    p_turno: "matutino",
    p_espacio: 1,
  } as never);
  expect(error).toBeNull();
  // Vuelve a la hoja, con lo contestado y en la ambulancia en que se fue.
  await page.goto(`/censo/${p.id}/egreso?se_fue=1`);
  await expect(cambio(page, "cirugia")).toBeVisible({ timeout: 20_000 });
  await expect(hoja(page)).toContainText("Ya se fue en ella");
  await avisaYLuegoGuarda(page, p, "cirugia");
  expect(cirugia(p.cx)).toBe("suspendida|false");
  expect(medio(p.id)).toBe("ambulancia");
});

test("la movieron mientras esperaba la ambulancia: se pregunta el motivo y sale en ambulancia", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Quince", "355");
  await entrarJefe(page, e.j);
  await abrir(page, p.id);
  await alerta(page).getByRole("button", { name: "Ya no necesita cirugía" }).click();
  await hoja(page)
    .getByRole("button", { name: /^En ambulancia/ })
    .click();
  await hoja(page).getByRole("button", { name: "Hay que pedirla" }).click();
  await hoja(page).getByRole("button", { name: "Dejar en alta demorada" }).click();
  await expect(page.locator("[data-prueba=resultado-salida]:visible")).toBeVisible();
  await mover(e, p.prog);

  await page.goto(`/censo/${p.id}/egreso?se_fue=1`);
  await expect(alerta(page)).toContainText("Su cirugía cambió", { timeout: 20_000 });
  await alerta(page).getByRole("button", { name: "Ya no necesita cirugía" }).click();
  // La tarjeta de la alerta se cierra y sigue el paso de sus pendientes.
  await expect(alerta(page)).toHaveCount(0);
  await page.getByRole("button", { name: /^Ya se resolvieron/ }).click();
  await expect(hoja(page)).toContainText("Ya se fue en ella");
  await expect(hoja(page).getByRole("button", { name: /^En ambulancia/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await guardar(page).click();
  await expect(egresado(page)).toBeVisible({ timeout: 20_000 });
  expect(medio(p.id)).toBe("ambulancia");
});

test("desde su ficha: la alerta sale sobre ella, cancelar la deja abierta y egresar no la recarga", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Siete", "347");
  await entrarJefe(page, e.j);
  await page.goto(`/censo?paciente=${p.id}`);
  const ficha = page.locator(`[data-ficha-tarjeta="${p.id}"]`);
  const egresar = ficha.locator("[data-accion-ficha=egresar]");
  await expect(egresar).toBeVisible({ timeout: 20_000 });
  await egresar.click();
  await expect(alerta(page)).toContainText("Está programado para el");
  await expect(page).toHaveURL(new RegExp(`/censo\\?paciente=${p.id}`));
  await expect(ficha).toBeVisible();
  await sana(page, "piso-72-sobre-la-ficha");
  await alerta(page)
    .getByRole("button", { name: /^Cancelar/ })
    .click();
  await expect(alerta(page)).toHaveCount(0);
  await expect(egresar).toBeVisible();
  expect(cirugia(p.cx)).toBe("programada|true");

  await egresar.click();
  await alerta(page).getByRole("button", { name: "Ya no se quiere operar" }).click();
  await hoja(page).getByRole("button", { name: "Egresar y cancelar cirugía" }).click();
  await expect(egresado(page)).toContainText("Cancelada: ya no se quiere operar");
  expect(cirugia(p.cx)).toBe("suspendida|false");

  // Al deshacer, su ficha no tapa lo que quedó: se abre al cerrarlo.
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(deshecho(page)).toContainText("La cirugía regresó a su lugar");
  await expect(page.locator("#contenido:visible")).toContainText(p.nombre);
  await expect(ficha).toBeHidden();
  await page.getByRole("dialog").getByRole("button", { name: "Listo", exact: true }).click();
  await expect(deshecho(page)).toHaveCount(0);
  await expect(ficha).toBeVisible();
});

test("la movieron mientras se veía la alerta: no se guarda y se enseña el día nuevo", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Cuatro", "344");
  await entrarJefe(page, e.j);
  await abrir(page, p.id);
  await alerta(page).getByRole("button", { name: "Ya no se quiere operar" }).click();
  const jefe = await clienteJefe(e.j);
  const { error } = await jefe.schema("app").rpc("fn_ms_mover", {
    p_programacion: p.prog,
    p_version: null,
    p_sala: e.sala2,
    p_fecha: e.dia(2),
    p_turno: "matutino",
    p_espacio: 1,
  } as never);
  expect(error).toBeNull();
  await hoja(page).getByRole("button", { name: "Egresar y cancelar cirugía" }).click();
  await expect(hoja(page)).toContainText("Su cirugía programada cambió mientras lo egresabas");
  const dia = String(Number(e.dia(2).slice(8)));
  await expect(hoja(page)).toContainText(new RegExp(`Cirugía del \\S+ ${dia} de `));
  expect(cirugia(p.cx)).toBe("programada|true");
  expect(await estancia(p.id)).toMatchObject({ egreso_tipo: null });
  // Ya con el día nuevo y el aviso a la vista (un segundo), se guarda.
  await expect(hoja(page).locator('[data-avisos="vistos"]')).toBeVisible();
  await hoja(page).getByRole("button", { name: "Egresar y cancelar cirugía" }).click();
  await expect(egresado(page)).toBeVisible();
});

const mover = async (e: Escenario, prog: string) => {
  const { error } = await (await clienteJefe(e.j)).schema("app").rpc("fn_ms_mover", {
    p_programacion: prog,
    p_version: null,
    p_sala: e.sala2,
    p_fecha: e.dia(2),
    p_turno: "matutino",
    p_espacio: 1,
  } as never);
  expect(error).toBeNull();
};
const quitar = async (e: Escenario, cx: string) => {
  const { error } = await (
    await clienteJefe(e.j)
  )
    .schema("app")
    .rpc("fn_suspender", { p_cirugia: cx, p_tipo: "suspendida", p_causa: "falta_insumos" });
  expect(error).toBeNull();
};
const pideMaterial = (cx: string) =>
  psql(`insert into public.solicitudes_material (unidad_id, servicio_id, origen, cirugia_id, estancia_id, nombre)
        select unidad_id, servicio_id, 'piso', id, estancia_id, 'Placa de prueba' from public.cirugias where id = '${cx}'`);
const guardar = (page: Page) =>
  hoja(page).getByRole("button", { name: "Egresar y cancelar cirugía" });
const cambio = (page: Page, cual: string) => hoja(page).locator(`[data-cambio=${cual}]`);
/** El primer toque no guarda y lo contestado sigue; visto el aviso, el siguiente sí. */
async function avisaYLuegoGuarda(
  page: Page,
  p: { id: string },
  cual: string,
  dice = "No se guardó nada",
  contestado = "Ya no se quiere operar",
) {
  await guardar(page).click();
  await expect(hoja(page)).toContainText(dice, { timeout: 20_000 });
  expect(await estancia(p.id)).toMatchObject({ egreso_tipo: null });
  await expect(hoja(page)).toContainText(contestado);
  await expect(cambio(page, cual)).toBeVisible({ timeout: 20_000 });
  await expect(hoja(page).locator('[data-avisos="vistos"]')).toBeVisible({ timeout: 20_000 });
  await guardar(page).click();
  await expect(egresado(page)).toBeVisible({ timeout: 20_000 });
  expect(await estancia(p.id)).toMatchObject({ egreso_tipo: "alta" });
}
const abrirEnSuFicha = async (page: Page, id: string) => {
  await page.goto(`/censo?paciente=${id}`);
  await page
    .locator(`[data-ficha-tarjeta="${id}"] [data-accion-ficha=egresar]`)
    .click({ timeout: 20_000 });
};

for (const [desde, entrar] of [
  ["su ficha", abrirEnSuFicha],
  ["su página", abrir],
] as const) {
  // Lento: el aviso no se da por visto con lo de antes, y no pide un tercer toque.
  for (const [como, tarda] of [
    ["", 0],
    [", aunque la relectura tarde 2.5 s", 2_500],
  ] as const)
    test(`desde ${desde}, la mueven con la hoja abierta y nada relee: la base lo rechaza, avisa, lo escrito sigue y otro toque guarda${como}`, async ({
      page,
    }) => {
      const e = await sembrarMiServicio();
      const p = await programado(e, "Paciente Prueba Catorce", "354");
      await entrarJefe(page, e.j);
      await entrar(page, p.id);
      await alerta(page).getByRole("button", { name: "Otra causa" }).click();
      await alerta(page).getByRole("button", { name: "Escribir la causa" }).click();
      await alerta(page).getByRole("textbox").fill("Causa de prueba escrita");
      await alerta(page).getByRole("button", { name: "Continuar" }).click();
      await expect(guardar(page)).toBeVisible();
      await mover(e, p.prog);
      await page.waitForTimeout(6_000);
      await expect(hoja(page).locator("[data-cambio]")).toHaveCount(0);
      if (tarda)
        await page.route(/./, async (r) => {
          const { rsc } = r.request().headers();
          if (rsc || r.request().url().includes("/api/censo/egreso"))
            await new Promise((listo) => setTimeout(listo, tarda));
          await r.continue();
        });
      await avisaYLuegoGuarda(
        page,
        p,
        "cirugia",
        "Su cirugía programada cambió mientras lo egresabas",
        "Causa de prueba escrita",
      );
      expect(cirugia(p.cx)).toBe("suspendida|false");
    });

  test(`desde ${desde}, la mueven con la hoja abierta y la pantalla se relee por otra cosa: lo dice ahí y con eso se guarda`, async ({
    page,
  }) => {
    const e = await sembrarMiServicio();
    const p = await programado(e, "Paciente Prueba Ocho", "348");
    await entrarJefe(page, e.j);
    await entrar(page, p.id);
    await alerta(page).getByRole("button", { name: "Ya no se quiere operar" }).click();
    await expect(guardar(page)).toBeVisible();
    await mover(e, p.prog);
    // Con la hoja abierta el en vivo no relee; lo hace el guardado, porque también cambió su cama.
    psql(`update public.estancias set cama = '358' where id = '${p.id}'`);
    await avisaYLuegoGuarda(page, p, "cirugia", "cambió mientras elegías");
  });

  test(`desde ${desde}, cambia solo su material con la hoja abierta: avisa y el primer toque no guarda`, async ({
    page,
  }) => {
    const e = await sembrarMiServicio();
    const p = await programado(e, "Paciente Prueba Nueve", "349");
    await entrarJefe(page, e.j);
    await entrar(page, p.id);
    await alerta(page).getByRole("button", { name: "Ya no se quiere operar" }).click();
    await expect(guardar(page)).toBeVisible();
    pideMaterial(p.cx);
    // Un cambio de puro material no avisa a Piso: lo detiene la base.
    await avisaYLuegoGuarda(
      page,
      p,
      "material",
      "El material de su cirugía cambió mientras lo egresabas",
    );
  });
}

test("la mueven y se recarga: el borrador sigue, avisa en la hoja y el primer toque no guarda", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Diez", "350");
  await entrarJefe(page, e.j);
  await abrir(page, p.id);
  await alerta(page).getByRole("button", { name: "Ya no se quiere operar" }).click();
  await expect(guardar(page)).toBeVisible();
  await page.goto("about:blank");
  await mover(e, p.prog);
  await page.goto(`/censo/${p.id}/egreso`);
  await expect(cambio(page, "cirugia")).toBeVisible({ timeout: 20_000 });
  await avisaYLuegoGuarda(page, p, "cirugia");
});

test("recargar sin cambios: el borrador sigue y se guarda con un toque", async ({ page }) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Once", "351");
  await entrarJefe(page, e.j);
  await abrir(page, p.id);
  await alerta(page).getByRole("button", { name: "Ya no se quiere operar" }).click();
  await expect(guardar(page)).toBeVisible();
  await page.reload();
  await expect(guardar(page)).toBeVisible({ timeout: 20_000 });
  await guardar(page).click();
  await expect(egresado(page)).toBeVisible();
});

test("un borrador de antes, sin lo que se veía: avisa y el primer toque no guarda", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Doce", "352");
  await entrarJefe(page, e.j);
  await abrir(page, p.id);
  await alerta(page).getByRole("button", { name: "Ya no se quiere operar" }).click();
  await expect(guardar(page)).toBeVisible();
  // Al irse se guarda el borrador; al volver, antes de que la app lo lea, se le quita lo nuevo.
  await page.addInitScript(() => {
    for (const k of Object.keys(sessionStorage)) {
      const v = sessionStorage.getItem(k)!;
      if (v.includes("ademas"))
        sessionStorage.setItem(
          k,
          JSON.stringify(JSON.parse(v, (c, x) => (c === "ademas" ? undefined : x))),
        );
    }
  });
  await page.reload();
  await expect(guardar(page)).toBeVisible({ timeout: 20_000 });
  await guardar(page).click();
  await expect(hoja(page)).toContainText("No se sabe si algo del paciente cambió");
  expect(await estancia(p.id)).toMatchObject({ egreso_tipo: null });
  await expect(hoja(page).locator('[data-avisos="vistos"]')).toBeVisible();
  await guardar(page).click();
  await expect(egresado(page)).toBeVisible();
});

test("la quitan y se recarga: se dice que ya no tiene y se contesta de nuevo", async ({ page }) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Trece", "353");
  await entrarJefe(page, e.j);
  await abrir(page, p.id);
  await alerta(page).getByRole("button", { name: "Ya no se quiere operar" }).click();
  await expect(guardar(page)).toBeVisible();
  await page.goto("about:blank");
  await quitar(e, p.cx);
  await page.goto(`/censo/${p.id}/egreso`);
  await expect(page.locator("[data-prueba=cirugia-cambio]:visible")).toContainText(
    "Ya no tiene cirugía programada",
    { timeout: 20_000 },
  );
  expect(await estancia(p.id)).toMatchObject({ egreso_tipo: null });
});

test("la quitaron mientras se veía la alerta: no se egresa, se dice y se pregunta de nuevo", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Seis", "346");
  await entrarJefe(page, e.j);
  await abrir(page, p.id);
  await alerta(page).getByRole("button", { name: "Ya no se quiere operar" }).click();
  const jefe = await clienteJefe(e.j);
  const { error } = await jefe
    .schema("app")
    .rpc("fn_suspender", { p_cirugia: p.cx, p_tipo: "suspendida", p_causa: "falta_insumos" });
  expect(error).toBeNull();
  await hoja(page).getByRole("button", { name: "Egresar y cancelar cirugía" }).click();
  await expect(page.locator("[data-prueba=cirugia-cambio]:visible")).toContainText(
    "Ya no tiene cirugía programada",
  );
  expect(await estancia(p.id)).toMatchObject({ egreso_tipo: null });
});

test("hoy, con la hora pasada y sin cerrar: manda a cerrarla; sin cirugía, el egreso de siempre", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Cinco", "345", "now() - interval '1 minute'");
  await entrarJefe(page, e.j);
  await abrir(page, p.id);
  await expect(alerta(page)).toContainText("y no se ha cerrado");
  await expect(alerta(page).getByRole("link", { name: "Cerrar la cirugía" })).toHaveAttribute(
    "href",
    new RegExp(p.cx),
  );
  await sana(page, "piso-72-por-cerrar");

  await page.goto(`/censo/${e.piso}/egreso`);
  await expect(page.locator("[data-pregunta]:visible").first()).toHaveText("¿Cómo egresa?", {
    timeout: 20_000,
  });
  await expect(alerta(page)).toHaveCount(0);
});

const registro = (page: Page) => page.locator("[data-prueba=registro-con-cirugia]");
const causa = (cx: string) =>
  psql(`select causa from public.cirugia_suspensiones where cirugia_id = '${cx}'
          order by registrada_en desc limit 1`).trim();

for (const t of [
  { nombre: "1280", tamano: { width: 1280, height: 800 } },
  { nombre: "390", tamano: { width: 390, height: 844 } },
])
  test(`${t.nombre}: retirar por error dice qué se cancela, y «Deshacer» lo regresa todo`, async ({
    page,
  }) => {
    await page.setViewportSize(t.tamano);
    const e = await sembrarMiServicio();
    const p = await programado(e, "Paciente Prueba Ocho", "348");
    await entrarJefe(page, e.j);
    await page.goto(`/censo?paciente=${p.id}`);
    const ficha = page.getByRole("dialog", { name: p.nombre });
    await ficha.getByRole("button", { name: "Más", exact: true }).click();
    await ficha.getByRole("button", { name: /^Retirar por error/ }).click();
    await expect(registro(page)).toContainText("Al retirarlo se cancela");
    await expect(registro(page)).toContainText("La sala queda libre");
    const confirmar = registro(page).getByRole("button", { name: "Retirar y cancelar cirugía" });
    await expect(confirmar).toBeDisabled();
    await sana(page, `piso-124-${t.nombre}-retirar`);
    await registro(page)
      .getByRole("button", { name: /^Cancelar/ })
      .click();
    expect(cirugia(p.cx)).toBe("programada|true");

    await ficha.getByRole("button", { name: /^Retirar por error/ }).click();
    await registro(page).getByRole("textbox").fill("Se capturó dos veces");
    await confirmar.click();
    await expect(egresado(page)).toContainText("Cancelada: registro por error");
    await sana(page, `piso-124-${t.nombre}-retirado`);
    expect(cirugia(p.cx)).toBe("cancelada|false");
    expect(causa(p.cx)).toBe("egreso_registro_error");

    await page.getByRole("button", { name: "Deshacer", exact: true }).click();
    await expect(deshecho(page)).toContainText("La cirugía regresó a su lugar");
    await sana(page, `piso-124-${t.nombre}-regreso`);
    expect(cirugia(p.cx)).toBe("programada|true");
    expect(await estancia(p.id)).toMatchObject({ egreso_tipo: null });
  });

for (const t of [
  { nombre: "1280", tamano: { width: 1280, height: 800 } },
  { nombre: "390", tamano: { width: 390, height: 844 } },
])
  test(`${t.nombre}: anular el ingreso con cirugía: un toque más, con la tarjeta; sin confirmar no cambia nada`, async ({
    page,
  }) => {
    await page.setViewportSize(t.tamano);
    const e = await sembrarMiServicio();
    const p = await programado(e, "Paciente Prueba Nueve", "349", undefined, 0);
    await entrarJefe(page, e.j);
    await page.goto(`/censo?paciente=${p.id}`);
    await page.getByRole("button", { name: /^Anular ingreso/ }).click();
    await expect(registro(page)).toContainText("Al anular el ingreso se cancela");
    expect(cirugia(p.cx)).toBe("programada|true");
    await sana(page, `piso-124-${t.nombre}-anular`);
    await registro(page).getByRole("button", { name: "Anular ingreso y cancelar cirugía" }).click();
    await expect(egresado(page)).toContainText("Ingreso anulado");
    expect(cirugia(p.cx)).toBe("cancelada|false");
    expect(await estancia(p.id)).toMatchObject({ egreso_tipo: "registro_invalido" });
    await page.getByRole("button", { name: "Deshacer", exact: true }).click();
    await expect(deshecho(page)).toBeVisible();
    expect(cirugia(p.cx)).toBe("programada|true");
  });

test("cambia su material con la tarjeta abierta: avisa, el toque inmediato no guarda y el siguiente sí", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Diez", "350", undefined, 0);
  await entrarJefe(page, e.j);
  await page.goto(`/censo?paciente=${p.id}`);
  await page.getByRole("button", { name: /^Anular ingreso/ }).click();
  const confirmar = registro(page).getByRole("button", {
    name: "Anular ingreso y cancelar cirugía",
  });
  await expect(confirmar).toBeVisible();
  pideMaterial(p.cx);
  await confirmar.click();
  await expect(registro(page)).toContainText("Su cirugía cambió");
  await confirmar.click();
  await sana(page, "piso-124-1280-cambio");
  expect(cirugia(p.cx)).toBe("programada|true");
  await expect(async () => {
    await confirmar.click();
    await expect(egresado(page)).toContainText("Ingreso anulado", { timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  expect(cirugia(p.cx)).toBe("cancelada|false");
});

test("la de consulta externa: lo dice antes, conserva su lugar y «Deshacer» la vuelve a ligar", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Once", "351");
  psql(`update public.cirugias set origen = 'externa' where id = '${p.cx}'`);
  const ligada = () =>
    psql(`select estancia_id is not null from public.cirugias where id = '${p.cx}'`).trim();
  await entrarJefe(page, e.j);
  await page.goto(`/censo?paciente=${p.id}`);
  const ficha = page.getByRole("dialog", { name: p.nombre });
  await ficha.getByRole("button", { name: "Más", exact: true }).click();
  await ficha.getByRole("button", { name: /^Retirar por error/ }).click();
  const modal = page.getByRole("dialog", { name: "Retirar por error" });
  await expect(modal).toContainText(
    "viene de consulta externa: conserva su fecha, su sala y su material",
  );
  await modal.getByRole("textbox").fill("Se capturó dos veces");
  await modal.getByRole("button", { name: "Retirar del censo" }).click();
  const deshacer = page.getByRole("button", { name: "Deshacer", exact: true });
  await expect(deshacer).toBeVisible();
  expect(cirugia(p.cx)).toBe("programada|true");
  expect(ligada()).toBe("f");
  await deshacer.click();
  await expect.poll(ligada).toBe("t");
  expect(cirugia(p.cx)).toBe("programada|true");
});
