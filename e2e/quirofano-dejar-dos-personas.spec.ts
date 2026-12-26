import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { cerrarTarjeta, entrarDosPersonas, tarjetaDeChoque, TAMANOS } from "./apoyo/dos-personas";
import {
  abrirCola,
  capturar,
  chip,
  clave,
  clienteJefe,
  espacio,
  uuid,
  type Escenario,
} from "./apoyo/mi-servicio-bloques";
import { esperarHidratacion } from "./apoyo/reposo";
import { haySupabase, idDe, motivoSinSupabase, psql } from "./apoyo/supabase";

/**
 * La tarjeta de choque en Quirófano: «Dejar…» quita de la pantalla solo lo que no se guardó y enseña el de ahora; la X
 * conserva lo escrito. Ninguna de las dos guarda. En computadora y a 390 px. Datos ficticios.
 */
test.skip(!haySupabase, motivoSinSupabase);
test.setTimeout(240_000);
test.use({ actionTimeout: 15_000 });

const deCirugia = (id: string, que: string) =>
  psql(`select ${que} from public.cirugias where id = '${uuid(id)}'`);
const CODIGO = "procedimiento_planeado_cie9 || ' ' || procedimiento_planeado_texto";
/** El código que Ana guarda mientras Beto escribe el suyo. */
const ponerCodigoDeAna = (id: string) =>
  psql(`update public.cirugias set procedimiento_planeado_cie9 = '79.35',
               procedimiento_planeado_texto = 'De Ana' where id = '${uuid(id)}'`);
const dejar = async (page: Page, nombre: string | RegExp) => {
  await tarjetaDeChoque(page).getByRole("button", { name: nombre }).click();
  await expect(tarjetaDeChoque(page)).toHaveCount(0);
};
const abrirFicha = async (page: Page, e: Escenario) => {
  await page.goto(
    `/quirofano?vista=${page.viewportSize()!.width < 700 ? "dia" : "semana"}&fecha=${e.dia(1)}`,
  );
  await expect(chip(page, e.prog.rosa)).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(chip(page, e.prog.rosa));
  await chip(page, e.prog.rosa).click();
  return page.getByRole("dialog", { name: /Rosa May/ });
};
const escribirCodigo = async (donde: ReturnType<Page["locator"]>, texto: string) => {
  const op = donde.locator("[data-codigo-operacion]");
  await op.getByRole("combobox").fill("81.52");
  await op.locator('[role="option"][data-codigo="81.52"]').first().click();
  const complemento = op.getByRole("textbox", { name: /Complemento/ });
  await complemento.fill(texto);
  return complemento;
};
const moderan = async (e: Escenario) => {
  const suplente = uuid(await idDe(e.servicioId, e.j.medicos[0]));
  psql(`insert into public.moderadores_colegiada (unidad_id, servicio_id, personal_id, personal_servicio_id)
        select '${e.unidadId}', '${e.servicioId}', x, '${e.servicioId}'
          from unnest(array['${suplente}', '${e.jefePersonal}']::uuid[]) x on conflict do nothing`);
};

for (const [nombre, viewport] of TAMANOS) {
  const telefono = viewport.width < 700;

  test(`${nombre}: cirujano, sangre y notas de la ficha, uno por uno`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const beto = paginas[1];
    const [, medico2, medico3] = e.j.medicos;
    const ficha = await abrirFicha(beto, e);
    const mas = ficha.locator("[data-ms-mas-datos]");
    if (await mas.isVisible()) await mas.click();
    await ficha.locator("[data-ms-cambiar-datos]").click();
    const cirujano = ficha.getByRole("combobox");
    const notas = ficha.getByRole("textbox", { name: "Notas" });
    const guardar = ficha.locator("[data-ms-guardar-datos]");
    const elegido = cirujano.locator("option:checked");
    const boton = (n: string) => ficha.getByRole("button", { name: n, exact: true });
    await cirujano.selectOption({ label: medico3 });
    await ficha.getByRole("switch", { name: "Requiere sangre" }).click();
    await boton("O−").click();
    await notas.fill("Nota de Beto");
    // Ana guarda los tres mientras tanto.
    psql(`update public.cirugias set sangre_paquetes = 3, sangre_tipo = 'A+', notas = 'Nota de Ana',
                 cirujano_id = '${uuid(await idDe(e.servicioId, medico2))}' where id = '${uuid(e.cx.rosa)}'`);
    const hay = () => deCirugia(e.cx.rosa, "concat_ws('|', sangre_paquetes || sangre_tipo, notas)");

    await guardar.click();
    await expect(tarjetaDeChoque(beto)).toContainText("El cirujano ya cambió");
    await cerrarTarjeta(beto);
    await expect(elegido).toHaveText(medico3);
    await guardar.click();
    await dejar(beto, `Dejar ${medico2}`);
    await expect(elegido).toHaveText(medico2);
    await expect(notas).toHaveValue("Nota de Beto");
    await expect(boton("O−")).toHaveAttribute("aria-pressed", "true");
    // Lo dejado ya no vuelve a preguntar: sigue con lo demás que está escrito.
    await guardar.click();
    await expect(tarjetaDeChoque(beto)).toContainText("La sangre ya cambió");
    await dejar(beto, /^Dejar 3 paquetes/);
    await expect(boton("A+")).toHaveAttribute("aria-pressed", "true");
    await expect(boton("3")).toHaveAttribute("aria-pressed", "true");
    await expect(notas).toHaveValue("Nota de Beto");
    await guardar.click();
    await expect(tarjetaDeChoque(beto)).toContainText("Alguien más ya lo escribió");
    await dejar(beto, "Dejar solo el de ahora");
    await expect(notas).toHaveValue("Nota de Ana");
    await capturar(beto, `dejar-datos-${nombre}`);
    expect(hay()).toBe("3A+|Nota de Ana");
    // Ya visto, cambiarlo no choca.
    await notas.fill("Nota de los dos");
    await guardar.click();
    await expect(ficha.locator("[data-ms-datos]")).toHaveAttribute("data-ms-datos", "");
    expect(hay()).toBe("3A+|Nota de los dos");
    await cerrar();
  });

  test(`${nombre}: el código, en la ficha y al programar`, async ({ browser }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const beto = paginas[1];
    psql(`update public.cirugias set procedimiento_planeado_cie9 = null, diagnostico_cie10 = 'S42.2',
                 diagnostico_texto = 'Fractura de prueba'
           where id in ('${uuid(e.cx.rosa)}', '${uuid(e.cx.pedro)}')`);
    // En la ficha: sale lo escrito y se ve el que quedó.
    const ficha = await abrirFicha(beto, e);
    await ficha.getByRole("button", { name: "Poner código" }).click();
    await escribirCodigo(ficha, "De Beto");
    ponerCodigoDeAna(e.cx.rosa);
    await ficha.locator("[data-guardar-codigo]").click();
    await dejar(beto, "Dejar el de ahora");
    await expect(ficha.locator("[data-ms-poner-codigo]")).toHaveCount(0);
    await expect(ficha).toContainText("79.35", { timeout: 20_000 });
    await expect(ficha).toContainText("De Ana");
    expect(deCirugia(e.cx.rosa, CODIGO)).toBe("79.35 De Ana");

    // Al programar una de consulta externa que no lo tiene.
    await beto.goto(`/quirofano?vista=${telefono ? "dia" : "semana"}&fecha=${e.dia(2)}`);
    const lugar = clave(e.sala1, e.dia(2), "matutino", 1);
    const item = beto.locator(`[data-ms-cola-item='${e.cx.pedro}']:visible`);
    if (telefono) {
      const boton = beto.locator("[data-boton-por-programar]");
      await expect(boton).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(boton);
      await boton.click();
      await beto.getByRole("dialog").locator("[data-ms-pestana='externa']").click();
      await item.click();
      await beto.locator(`[data-ms-libre="${lugar}"]`).click();
    } else {
      const tira = beto
        .locator("[data-ms-tira-cola='externa'], [data-ms-pestana='externa']")
        .first();
      await expect(tira).toBeVisible({ timeout: 30_000 });
      await esperarHidratacion(tira);
      await abrirCola(beto, "externa");
      await item.click();
      await espacio(beto, lugar).click();
    }
    const hoja = beto.getByRole("dialog", { name: "Falta el código" });
    const seguir = hoja.locator("[data-guardar-codigo], [data-ms-guardar-codigo]");
    const complemento = await escribirCodigo(hoja, "De Beto");
    ponerCodigoDeAna(e.cx.pedro);
    await seguir.click();
    await expect(tarjetaDeChoque(beto)).toContainText("La operación ya tiene código");
    // La X se detiene y conserva lo escrito.
    await cerrarTarjeta(beto);
    await expect(complemento).toHaveValue("De Beto");
    await expect(hoja.locator("[data-codigo-operacion]")).toContainText("81.52");
    await capturar(beto, `cerrar-al-programar-${nombre}`);
    expect(deCirugia(e.cx.pedro, "estado")).toBe("en_cola");
    // Al dejar el de ahora, se programa sola con ese.
    await seguir.click();
    await dejar(beto, "Dejar el de ahora");
    await expect(hoja).toHaveCount(0);
    await expect.poll(() => deCirugia(e.cx.pedro, "estado")).toBe("programada");
    expect(deCirugia(e.cx.pedro, CODIGO)).toBe("79.35 De Ana");
    await expect(
      beto
        .locator(`[data-ms-turno='${e.sala1}|${e.dia(2)}|matutino'] [data-ms-chip]`)
        .or(beto.locator("[data-ms-chip]", { hasText: "Pedro Ek" }))
        .first(),
    ).toBeVisible();
    await cerrar();
  });

  test(`${nombre}: anestesiólogo, procedencia, y nombre y siglas de los ajustes`, async ({
    browser,
  }) => {
    const { e, paginas, cerrar } = await entrarDosPersonas(browser, viewport, true);
    const beto = paginas[1];
    await moderan(e);
    psql(`with o as (insert into public.cirugias_otros_servicios (unidad_id, servicio_id, servicio_hospital_id, paciente_nombre)
                     select '${e.unidadId}', '${e.servicioId}', h.id, 'Paula Ficticia Uc' from public.servicios_hospital h
                      where h.unidad_id = '${e.unidadId}' and h.abreviatura = 'CG' and h.quitado_en is null
                     returning id, servicio_hospital_id)
          insert into public.programaciones_quirofano (unidad_id, servicio_id, servicio_hospital_id, sala_id, fecha, turno,
              inicio, fin, cirugia_otro_id, estado, espacio, origen)
          select '${e.unidadId}', '${e.servicioId}', o.servicio_hospital_id, '${e.sala3}', '${e.dia(1)}', 'vespertino',
                 ('${e.dia(1)}'::timestamp + interval '15 hours') at time zone app.zona_horaria_unidad('${e.unidadId}'),
                 ('${e.dia(1)}'::timestamp + interval '16 hours') at time zone app.zona_horaria_unidad('${e.unidadId}'),
                 o.id, 'programada', 1, 'apartado' from o`);
    await beto.routeWebSocket(/\/realtime\//, () => undefined);
    await beto.goto(`/quirofano/colegiada/oficial?dia=${e.dia(1)}`);
    const fila = beto.locator("[data-fila-oficial]", { hasText: "Paula Ficticia" });
    await expect(fila).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(fila);
    const turno = beto.locator("[data-anestesiologo-turno]").first();
    await turno.click();
    await beto.getByLabel("Buscar o escribir un nombre").fill("Dr. Ficticio Dos");
    psql(`insert into public.mesa_anestesiologos (unidad_id, servicio_id, fecha, sala_id, turno, nombre, puesto_por)
          select distinct p.unidad_id, '${e.servicioId}'::uuid, p.fecha, p.sala_id, p.turno, 'Dra. Ficticia Uno', '${e.jefePersonal}'::uuid
            from public.programaciones_quirofano p where p.unidad_id = '${e.unidadId}' and p.fecha = '${e.dia(1)}'`);
    await beto.locator("[data-poner-nuevo]").click();
    await dejar(beto, "Dejar Dra. Ficticia Uno");
    // Era lo único de la hoja: se cierra y su renglón dice el de ahora.
    await expect(beto.locator("[data-hoja-anestesiologo]")).toHaveCount(0);
    await expect(turno).toContainText("Dra. Ficticia Uno", { timeout: 20_000 });

    await fila.click();
    await beto.locator("[data-poner-procedencia]").getByRole("button", { name: "En cama" }).click();
    await beto.getByLabel("Número de cama").fill("218");
    psql(
      `update public.cirugias_otros_servicios set procedencia = 'Externo' where unidad_id = '${e.unidadId}'`,
    );
    await beto.getByLabel("Número de cama").press("Enter");
    await dejar(beto, "Dejar Externo");
    await expect(beto.locator("[data-ficha-oficial]")).toContainText("Externo", {
      timeout: 20_000,
    });
    await expect(beto.getByLabel("Número de cama")).toHaveCount(0);

    // Nombre de la sala: es lo único de su hoja.
    await beto.goto("/configuracion/quirofano/salas");
    const laSala = beto.locator('article[data-sala="Sala 3"]');
    await expect(laSala).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(laSala.locator("button").first());
    const abrir = laSala.locator("[data-abrir-sala]");
    if (await abrir.isVisible()) await abrir.click();
    const lapiz = beto.getByRole("button", { name: "Cambiar el nombre de la Sala 3" });
    if (await lapiz.isVisible()) await lapiz.click();
    else await laSala.locator("[data-renombrar-sala]").click();
    const renombrar = beto.getByRole("dialog", { name: "Nombre de la sala" });
    await renombrar.getByLabel("Nombre de la sala").fill("Sala de Beto");
    psql(`update public.salas set nombre = 'Sala de Ana' where id = '${uuid(e.sala3)}'`);
    await renombrar.getByRole("button", { name: "Guardar" }).click();
    await dejar(beto, "Dejar el de ahora");
    await expect(renombrar).toBeHidden();
    await expect(beto.locator('article[data-sala="Sala de Ana"]')).toBeVisible();

    // Siglas: la hoja también trae el icono, así que sigue abierta con las de ahora.
    await beto.goto("/configuracion/quirofano/colegiada");
    const cg = beto.locator('[data-servicio-icono="CG"]');
    await expect(cg).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(cg);
    await cg.click();
    const siglas = beto.getByRole("dialog").getByLabel("Siglas", { exact: true });
    await siglas.fill("CGB");
    psql(
      `update public.servicios_hospital set abreviatura = 'CGA' where unidad_id = '${e.unidadId}' and abreviatura = 'CG'`,
    );
    await beto.locator("[data-guardar-siglas]").click();
    await cerrarTarjeta(beto);
    await expect(siglas).toHaveValue("CGB");
    await beto.locator("[data-guardar-siglas]").click();
    await dejar(beto, "Dejar CGA");
    await expect(siglas).toHaveValue("CGA");
    await expect(beto.locator("[data-guardar-siglas]")).toBeDisabled();
    expect(
      psql(
        `select count(*) from public.servicios_hospital where unidad_id = '${e.unidadId}' and abreviatura = 'CGA'`,
      ),
    ).toBe("1");

    // Festivo: sale el nombre escrito y la lista dice el de ahora.
    await beto.goto("/configuracion/quirofano/festivos?anio=2027");
    const agregar = beto.getByRole("button", { name: "Agregar festivo" });
    await expect(agregar).toBeVisible({ timeout: 30_000 });
    await esperarHidratacion(agregar);
    await beto.getByLabel("Fecha del festivo").fill("2027-01-06");
    await beto.getByLabel("Nombre del festivo").fill("Aniversario");
    psql(`insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
          values ('${e.unidadId}', '${e.servicioId}', '2027-01-06', 'Fumigación', 'agregado')`);
    await agregar.click();
    await dejar(beto, "Dejar lo de ahora");
    await expect(beto.getByLabel("Nombre del festivo")).toHaveValue("");
    await expect(beto.locator('[data-festivo="2027-01-06"]')).toContainText("Fumigación");
    await cerrar();
  });
}

test("computadora: al apartar en la mesa y en la lista «Sin código»", async ({ browser }) => {
  const { e, paginas, cerrar } = await entrarDosPersonas(browser, TAMANOS[0][1], true);
  const beto = paginas[1];
  await moderan(e);
  psql(
    `update public.cirugias set procedimiento_planeado_cie9 = null where id = '${uuid(e.cx.pedro)}'`,
  );
  psql(`insert into public.sala_semana_tipo (unidad_id, servicio_id, sala_id, dia_semana, turno, asignacion)
        select '${e.unidadId}', '${e.servicioId}', '${e.sala3}', d, 'matutino', 'colegiada' from generate_series(1, 5) d
        on conflict (unidad_id, sala_id, dia_semana, turno) do update set asignacion = 'colegiada'`);
  psql(`insert into public.colegiada_ciclos (unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
        select '${e.unidadId}', '${e.servicioId}', j.id, '${e.lunes}'::date, daterange('${e.lunes}'::date, '${e.lunes}'::date + 7),
               now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
          from public.colegiada_juntas j where j.unidad_id = '${e.unidadId}' and j.quitada_en is null
        on conflict (unidad_id, junta_id, semana) do update
          set carga_desde = excluded.carga_desde, junta_en = excluded.junta_en, limite_en = excluded.limite_en`);
  await beto.goto(`/quirofano/colegiada?vista=dia&dia=${e.lunes}`);
  const mas = beto.locator('button[data-libre][aria-label^="Sala 3, "]').first();
  await expect(mas).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(mas);
  await mas.click();
  const hoja = beto.getByRole("dialog");
  await hoja.locator(`li[data-ref="${e.cx.pedro}"] button.mesa-eli-t`).click();
  const captura = hoja.locator("[data-mesa-codigo]");
  const complemento = await escribirCodigo(captura, "De Beto");
  ponerCodigoDeAna(e.cx.pedro);
  await captura.locator("[data-guardar-codigo]").click();
  await cerrarTarjeta(beto);
  await expect(complemento).toHaveValue("De Beto");
  expect(deCirugia(e.cx.pedro, "estado")).toBe("en_cola");
  await captura.locator("[data-guardar-codigo]").click();
  await dejar(beto, "Dejar el de ahora");
  await expect.poll(() => deCirugia(e.cx.pedro, "estado")).toBe("programada");
  expect(deCirugia(e.cx.pedro, CODIGO)).toBe("79.35 De Ana");

  // En la lista falta también el diagnóstico: se deja la operación de Ana y lo escrito del diagnóstico sigue.
  const jefe = await clienteJefe(e.j);
  const { data, error } = await jefe.schema("app").rpc("fn_ms_programar", {
    p_ref_tipo: "estancia",
    p_ref_id: e.piso,
    p_sala: e.sala1,
    p_fecha: e.dia(2),
    p_turno: "matutino",
    p_espacio: 1,
    p_duracion_min: 60,
    p_sin_protocolo: true,
    p_codigos: { procedimiento_cie9: "79.35", procedimiento_texto: "Temporal" },
    p_clave: randomUUID(),
  } as never);
  expect(error).toBeNull();
  const dePiso = uuid(
    psql(`select cirugia_id from public.programaciones_quirofano
           where id = '${uuid(String((data as { programacion_id: string }).programacion_id))}'`),
  );
  psql(`update public.cirugias set procedimiento_planeado_cie9 = null, diagnostico_cie10 = null
         where id = '${dePiso}'`);
  await beto.goto(`/quirofano?vista=semana&fecha=${e.dia(1)}`);
  const boton = beto.locator("[data-sin-codigo]").first();
  await expect(boton).toBeVisible({ timeout: 30_000 });
  await esperarHidratacion(boton);
  await boton.click();
  const lista = beto.getByRole("dialog", { name: "Sin código" });
  await lista.getByRole("button", { name: "Completar" }).first().click();
  await escribirCodigo(lista, "De Beto");
  const dx = lista.locator("[data-codigo-diagnostico]");
  await dx.getByRole("combobox").fill("S42.2");
  await dx.locator('[role="option"]').first().click();
  const textoDx = dx.getByRole("textbox", { name: /Complemento/ });
  await textoDx.fill("Diagnóstico de Beto");
  ponerCodigoDeAna(dePiso);
  await lista.locator("[data-guardar-codigo]").click();
  await dejar(beto, "Dejar el de ahora");
  await expect(lista.locator("[data-codigo-operacion]")).toHaveCount(0);
  await expect(lista.locator("[data-codigo-dejado]")).toContainText("79.35");
  await expect(lista.locator("[data-codigo-dejado]")).toContainText("De Ana");
  await expect(textoDx).toHaveValue("Diagnóstico de Beto");
  await capturar(beto, "dejar-codigo-lista");
  await lista.locator("[data-guardar-codigo]").click();
  await expect.poll(() => deCirugia(dePiso, "diagnostico_texto")).toBe("Diagnóstico de Beto");
  expect(deCirugia(dePiso, CODIGO)).toBe("79.35 De Ana");
  await cerrar();
});
