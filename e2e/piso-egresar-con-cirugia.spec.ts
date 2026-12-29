import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { colisiones } from "./apoyo/colisiones";
import {
  capturar,
  clienteJefe,
  entrarJefe,
  sembrarMiServicio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { estancia, pacienteEn } from "./apoyo/salidas";
import { haySupabase, idDe, ipDePrueba, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * Piso: egresar a un paciente con cirugía programada (1461, maqueta docs/maquetas/egresar-con-cirugia).
 *  1. Cancelar no cambia nada; con el motivo se egresa y se cancela; «Deshacer» la regresa a su lugar.
 *  2. Otra persona programa ahí antes de «Deshacer»: esa se queda y la del paciente pasa a por programar.
 *  3. En ambulancia que todavía no está: no se cancela nada, y al irse no se vuelve a preguntar el motivo; si su cirugía cambió, sí.
 *  4. Cambió mientras se veía: no se guarda y se enseña el día nuevo.
 *  5. Desde su ficha, la alerta sale sobre ella.
 *  6. Hoy, con la hora pasada y sin cerrar: manda a cerrarla. 7. Sin cirugía: el egreso de siempre.
 *  8 y 9. «Retirar por error» y «Anular ingreso» (1476): la misma tarjeta, qué se cancela y «Deshacer».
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

const alerta = (page: Page) => page.locator("[data-prueba=alerta-cirugia-programada]");
const hoja = (page: Page) => page.locator("[data-prueba=hoja-egreso-con-cirugia]");
const egresado = (page: Page) => page.locator("[data-prueba=egresado-sin-cirugia]");
const deshecho = (page: Page) => page.locator("[data-prueba=egreso-deshecho]");

async function abrir(page: Page, id: string) {
  await page.goto(`/censo/${id}/egreso`);
  await expect(alerta(page)).toBeVisible({ timeout: 20_000 });
}
async function sana(page: Page, nombre: string) {
  await capturar(page, nombre);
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
    await expect(alerta(page)).toHaveCount(0);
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
    await page.getByRole("button", { name: "Listo", exact: true }).click();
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
  await expect(hoja(page)).toContainText("Ya no necesita cirugía", { timeout: 20_000 });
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
  await page.goto(`/censo/${p.id}/egreso?se_fue=1`);
  await expect(alerta(page)).toContainText("Su cirugía cambió", { timeout: 20_000 });
  await alerta(page).getByRole("button", { name: "Ya no necesita cirugía" }).click();
  await hoja(page).getByRole("button", { name: "Egresar y cancelar cirugía" }).click();
  await expect(egresado(page)).toBeVisible();
  expect(cirugia(p.cx)).toBe("suspendida|false");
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
  // Ya con el día nuevo a la vista, se guarda.
  await hoja(page).getByRole("button", { name: "Egresar y cancelar cirugía" }).click();
  await expect(egresado(page)).toBeVisible();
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

test("anular el ingreso con cirugía: un toque más, con la tarjeta; sin confirmar no cambia nada", async ({
  page,
}) => {
  const e = await sembrarMiServicio();
  const p = await programado(e, "Paciente Prueba Nueve", "349", undefined, 0);
  await entrarJefe(page, e.j);
  await page.goto(`/censo?paciente=${p.id}`);
  await page.getByRole("button", { name: /^Anular ingreso/ }).click();
  await expect(registro(page)).toContainText("Al anular el ingreso se cancela");
  expect(cirugia(p.cx)).toBe("programada|true");
  await sana(page, "piso-124-1280-anular");
  await registro(page).getByRole("button", { name: "Anular ingreso y cancelar cirugía" }).click();
  await expect(egresado(page)).toContainText("Ingreso anulado");
  expect(cirugia(p.cx)).toBe("cancelada|false");
  expect(await estancia(p.id)).toMatchObject({ egreso_tipo: "registro_invalido" });
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(deshecho(page)).toBeVisible();
  expect(cirugia(p.cx)).toBe("programada|true");
});
